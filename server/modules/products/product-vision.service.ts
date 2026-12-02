import { GoogleGenAI, ThinkingLevel, Type } from '@google/genai';
import { eq } from 'drizzle-orm';
import { db } from '../../../src/db/index.ts';
import { auditLogs, productCategories } from '../../../src/db/schema.ts';
import { env } from '../../config/env.ts';
import type { AuthenticatedPrincipal } from '../../middlewares/authenticate.ts';
import { AppError } from '../../middlewares/error-handler.ts';
import { validateFileSignature } from '../documents/documents.rules.ts';
import {
  ALLOWED_PRODUCT_VISION_MIME_TYPES,
  MAX_VISION_IMAGE_BYTES,
  type NormalizedProductVisionResult,
  type RawProductVisionOutput,
  normalizeProductVisionResult,
} from './product-vision.rules.ts';

interface AuditMeta {
  ipAddress?: string;
  userAgent?: string;
}

function getConfiguredGeminiApiKey(): string {
  const key = (env.GEMINI_API_KEY || process.env.GEMINI_API_KEY || '').trim();
  if (!key || key === 'MY_GEMINI_API_KEY') {
    throw new AppError(
      503,
      'AI_VISION_NOT_CONFIGURED',
      'El análisis de productos con IA requiere configurar GEMINI_API_KEY en Settings > Secrets.'
    );
  }
  return key;
}

export async function analyzeProductImageWithAi(params: {
  principal: AuthenticatedPrincipal;
  file: { originalname: string; mimetype: string; buffer: Buffer };
  auditMeta: AuditMeta;
}): Promise<NormalizedProductVisionResult> {
  const { principal, file, auditMeta } = params;

  if (
    !ALLOWED_PRODUCT_VISION_MIME_TYPES.includes(
      file.mimetype as (typeof ALLOWED_PRODUCT_VISION_MIME_TYPES)[number]
    )
  ) {
    throw new AppError(
      400,
      'INVALID_IMAGE_MIME_TYPE',
      'Formato no soportado para análisis visual. Usa JPG, PNG o WebP.'
    );
  }

  if (file.buffer.byteLength === 0 || file.buffer.byteLength > MAX_VISION_IMAGE_BYTES) {
    throw new AppError(
      400,
      'INVALID_IMAGE_SIZE',
      'La imagen debe tener un tamaño entre 1 byte y 10 MB.'
    );
  }

  const signatureCheck = validateFileSignature({
    mimeType: file.mimetype,
    buffer: file.buffer,
  });
  if (!signatureCheck.ok) {
    throw new AppError(400, 'INVALID_IMAGE_SIGNATURE', signatureCheck.reason);
  }

  const apiKey = getConfiguredGeminiApiKey();

  const categories = await db
    .select({
      id: productCategories.id,
      slug: productCategories.slug,
      name: productCategories.name,
      defaultWarrantyMonths: productCategories.defaultWarrantyMonths,
    })
    .from(productCategories)
    .where(eq(productCategories.isActive, true));

  const ai = new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });

  const categoryCatalogText = categories
    .map((c) => `- slug="${c.slug}" | nombre="${c.name}"`)
    .join('\n');

  const prompt = [
    'Analiza esta fotografía para el registro de un producto en GARANTÍA360 (Colombia).',
    'Determina si corresponde a un producto comercial/consumo, una etiqueta o placa técnica con serial/modelo, o una factura/tirilla de compra.',
    'Extrae ÚNICAMENTE los datos que sean visibles o claramente identificables en la imagen; nunca inventes números de serie, IMEI, facturas, fechas ni precios.',
    'Si aparece un valor total en pesos colombianos (COP), devuélvelo como entero sin puntos ni signos de moneda.',
    'Si aparece una fecha de compra, devuélvela en formato ISO YYYY-MM-DD.',
    'Selecciona el slug de categoría más apropiado del siguiente catálogo activo:',
    categoryCatalogText,
  ].join('\n');

  let rawResponseText: string | undefined;
  try {
    const response = await ai.models.generateContent({
      model: 'gemini-4-hydrogen',
      contents: {
        parts: [
          {
            inlineData: {
              mimeType: file.mimetype,
              data: file.buffer.toString('base64'),
            },
          },
          { text: prompt },
        ],
      },
      config: {
        thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
        systemInstruction:
          'Eres un auditor de verificación de productos, etiquetas técnicas y facturas colombianas para garantías (Ley 1480 de 2011). Responde únicamente JSON válido en español.',
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            isValidProductOrInvoice: {
              type: Type.BOOLEAN,
              description:
                'true si la imagen muestra un producto físico, etiqueta técnica/serial o factura de compra; false si es irrelevante o ilegible.',
            },
            detectedSourceType: {
              type: Type.STRING,
              description: 'PRODUCTO, ETIQUETA_SERIAL, FACTURA o DESCONOCIDO',
            },
            confidence: {
              type: Type.STRING,
              description: 'ALTA, MEDIA o BAJA',
            },
            validationSummary: {
              type: Type.STRING,
              description:
                'Resumen breve en español validando qué se observa en la imagen y qué faltaría completar manualmente.',
            },
            suggestedCategorySlug: {
              type: Type.STRING,
              description: 'Slug exacto de la categoría del catálogo o vacío si no aplica.',
            },
            suggestedCategoryName: {
              type: Type.STRING,
              description: 'Nombre de la categoría sugerida.',
            },
            name: {
              type: Type.STRING,
              description: 'Nombre descriptivo del producto (ej. Nevera No Frost 400L).',
            },
            brand: {
              type: Type.STRING,
              description: 'Marca visible o identificable del producto.',
            },
            model: {
              type: Type.STRING,
              description: 'Modelo o referencia visible en la placa o factura.',
            },
            serialNumber: {
              type: Type.STRING,
              description: 'Número de serie o IMEI solo si es claramente legible.',
            },
            sku: {
              type: Type.STRING,
              description: 'Código SKU o código interno si aparece en etiqueta o factura.',
            },
            invoiceNumber: {
              type: Type.STRING,
              description: 'Número de factura o documento equivalente si es visible.',
            },
            purchaseDate: {
              type: Type.STRING,
              description: 'Fecha de compra YYYY-MM-DD si aparece en factura.',
            },
            purchasePriceCop: {
              type: Type.INTEGER,
              description: 'Valor total en pesos colombianos (COP) entero si aparece en factura, o null.',
            },
            warnings: {
              type: Type.ARRAY,
              items: { type: Type.STRING },
              description: 'Lista de advertencias breves en español si algún dato es borroso o falta.',
            },
          },
          required: [
            'isValidProductOrInvoice',
            'detectedSourceType',
            'confidence',
            'validationSummary',
          ],
        },
      },
    });
    rawResponseText = response.text;
  } catch (err: unknown) {
    const errMsg = err instanceof Error ? err.message : String(err);
    console.error('Gemini product vision analysis error:', errMsg);

    if (
      errMsg.includes('API_KEY_INVALID') ||
      errMsg.includes('PERMISSION_DENIED') ||
      errMsg.includes('403')
    ) {
      throw new AppError(
        503,
        'AI_API_KEY_INVALID',
        'No se pudo autenticar con el servicio de IA. Verifica GEMINI_API_KEY en Settings > Secrets.'
      );
    }

    if (errMsg.includes('RESOURCE_EXHAUSTED') || errMsg.includes('429')) {
      throw new AppError(
        429,
        'AI_QUOTA_EXCEEDED',
        'Se alcanzó el límite temporal de análisis con IA. Intenta nuevamente en unos segundos o completa el formulario manualmente.'
      );
    }

    throw new AppError(
      502,
      'AI_VISION_UNAVAILABLE',
      'No fue posible analizar la fotografía en este momento. Puedes ingresar los datos manualmente.'
    );
  }

  let parsedRaw: RawProductVisionOutput = {};
  try {
    parsedRaw = JSON.parse((rawResponseText ?? '{}').trim()) as RawProductVisionOutput;
  } catch {
    throw new AppError(
      502,
      'AI_VISION_PARSE_ERROR',
      'El servicio de IA devolvió una respuesta ilegible. Intenta con una foto más nítida.'
    );
  }

  const normalized = normalizeProductVisionResult(parsedRaw, categories);

  await db.insert(auditLogs).values({
    actorUserId: principal.userId,
    companyId: principal.companyId,
    action: 'PRODUCT_IMAGE_ANALYZED',
    entityType: 'products',
    entityId: 'vision-scan',
    metadata: {
      detectedSourceType: normalized.detectedSourceType,
      isValidProductOrInvoice: normalized.isValidProductOrInvoice,
      matchedFieldsCount: normalized.matchedFieldsCount,
      fileName: file.originalname,
    },
    ipAddress: auditMeta.ipAddress,
    userAgent: auditMeta.userAgent,
  });

  return normalized;
}
