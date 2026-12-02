import * as React from 'react';
import { Camera, CheckCircle2, Loader2, Sparkles, Trash2, Upload, AlertTriangle } from 'lucide-react';
import { Button } from '../../components/ui/button.tsx';
import { ApiError, apiRequest } from '../../lib/api-client.ts';
import { formatCop } from '../../lib/utils.ts';

export interface ProductImageAnalysisResult {
  isValidProductOrInvoice: boolean;
  detectedSourceType: 'PRODUCTO' | 'ETIQUETA_SERIAL' | 'FACTURA' | 'DESCONOCIDO';
  confidence: 'ALTA' | 'MEDIA' | 'BAJA';
  validationSummary: string;
  categoryId: number | null;
  categoryName: string | null;
  warrantyMonths: number | null;
  name: string | null;
  brand: string | null;
  model: string | null;
  serialNumber: string | null;
  sku: string | null;
  invoiceNumber: string | null;
  purchaseDate: string | null;
  purchasePriceCop: number | null;
  warnings: string[];
  matchedFieldsCount: number;
}

interface ProductImageScannerProps {
  onAnalysisComplete: (analysis: ProductImageAnalysisResult, file: File) => void;
  onClearFile: () => void;
  saveAsDocument: boolean;
  onSaveAsDocumentChange: (checked: boolean) => void;
}

const SOURCE_LABELS: Record<ProductImageAnalysisResult['detectedSourceType'], string> = {
  PRODUCTO: 'Producto físico',
  ETIQUETA_SERIAL: 'Etiqueta técnica / Serial',
  FACTURA: 'Factura / Comprobante',
  DESCONOCIDO: 'Imagen no identificada',
};

export function ProductImageScanner({
  onAnalysisComplete,
  onClearFile,
  saveAsDocument,
  onSaveAsDocumentChange,
}: ProductImageScannerProps) {
  const fileInputRef = React.useRef<HTMLInputElement | null>(null);
  const videoRef = React.useRef<HTMLVideoElement | null>(null);
  const streamRef = React.useRef<MediaStream | null>(null);

  const [selectedFile, setSelectedFile] = React.useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = React.useState<string | null>(null);
  const [cameraOpen, setCameraOpen] = React.useState(false);
  const [cameraError, setCameraError] = React.useState<string | null>(null);
  const [isAnalyzing, setIsAnalyzing] = React.useState(false);
  const [analyzeError, setAnalyzeError] = React.useState<string | null>(null);
  const [analysis, setAnalysis] = React.useState<ProductImageAnalysisResult | null>(null);

  const stopCamera = React.useCallback(() => {
    if (streamRef.current) {
      for (const track of streamRef.current.getTracks()) {
        track.stop();
      }
      streamRef.current = null;
    }
    setCameraOpen(false);
  }, []);

  React.useEffect(() => {
    return () => {
      stopCamera();
      if (previewUrl) {
        URL.revokeObjectURL(previewUrl);
      }
    };
  }, [stopCamera, previewUrl]);

  const runAnalysis = async (file: File) => {
    setIsAnalyzing(true);
    setAnalyzeError(null);
    try {
      const formData = new FormData();
      formData.append('image', file);
      const response = await apiRequest<{ analysis: ProductImageAnalysisResult }>(
        '/products/analyze-image',
        {
          method: 'POST',
          body: formData,
        }
      );
      setAnalysis(response.analysis);
      onAnalysisComplete(response.analysis, file);
    } catch (err) {
      setAnalyzeError(
        err instanceof ApiError
          ? err.message
          : 'No se pudo analizar la fotografía. Puedes llenar los campos manualmente.'
      );
    } finally {
      setIsAnalyzing(false);
    }
  };

  const handleFileChosen = (file: File) => {
    if (previewUrl) {
      URL.revokeObjectURL(previewUrl);
    }
    const nextPreview = URL.createObjectURL(file);
    setSelectedFile(file);
    setPreviewUrl(nextPreview);
    setAnalysis(null);
    setCameraError(null);
    void runAnalysis(file);
  };

  const handleOpenLiveCamera = async () => {
    setCameraError(null);
    if (!navigator.mediaDevices?.getUserMedia) {
      setCameraError(
        'Tu navegador no permite vista de cámara en vivo. Usa "Subir o tomar foto".'
      );
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: 'environment' },
        audio: false,
      });
      streamRef.current = stream;
      setCameraOpen(true);
      requestAnimationFrame(() => {
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
        }
      });
    } catch {
      setCameraError(
        'No se pudo acceder a la cámara. Verifica permisos o carga una fotografía desde tu equipo.'
      );
    }
  };

  const handleCapturePhoto = () => {
    const video = videoRef.current;
    if (!video || video.videoWidth === 0 || video.videoHeight === 0) {
      return;
    }
    const canvas = document.createElement('canvas');
    canvas.width = video.videoWidth;
    canvas.height = video.videoHeight;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.drawImage(video, 0, 0, canvas.width, canvas.height);

    canvas.toBlob(
      (blob) => {
        if (!blob) return;
        const captured = new File([blob], `producto-${Date.now()}.jpg`, {
          type: 'image/jpeg',
        });
        stopCamera();
        handleFileChosen(captured);
      },
      'image/jpeg',
      0.92
    );
  };

  const handleReset = () => {
    stopCamera();
    if (previewUrl) {
      URL.revokeObjectURL(previewUrl);
    }
    setSelectedFile(null);
    setPreviewUrl(null);
    setAnalysis(null);
    setAnalyzeError(null);
    setCameraError(null);
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }
    onClearFile();
  };

  return (
    <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 space-y-3">
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <p className="text-sm font-semibold text-slate-900 flex items-center gap-1.5">
            <Sparkles className="h-4 w-4 text-blue-700" />
            <span>Autocompletar y validar con fotografía (IA)</span>
          </p>
          <p className="text-xs text-slate-600 mt-0.5">
            Toma o sube una foto del producto, su etiqueta de serial o la factura para
            validar y llenar campos automáticamente.
          </p>
        </div>

        <div className="flex flex-wrap gap-2 shrink-0">
          <input
            ref={fileInputRef}
            type="file"
            accept="image/jpeg,image/png,image/webp"
            capture="environment"
            className="hidden"
            onChange={(e) => {
              const file = e.target.files?.[0];
              if (file) {
                handleFileChosen(file);
              }
            }}
          />
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={isAnalyzing}
            onClick={() => fileInputRef.current?.click()}
          >
            <Upload className="h-3.5 w-3.5" />
            <span>Subir o tomar foto</span>
          </Button>
          {!cameraOpen ? (
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={isAnalyzing}
              onClick={() => void handleOpenLiveCamera()}
            >
              <Camera className="h-3.5 w-3.5" />
              <span>Cámara en vivo</span>
            </Button>
          ) : (
            <Button type="button" variant="outline" size="sm" onClick={stopCamera}>
              Cerrar cámara
            </Button>
          )}
        </div>
      </div>

      {cameraError && (
        <p className="text-xs text-amber-800 bg-amber-50 border border-amber-200 rounded-lg px-3 py-2">
          {cameraError}
        </p>
      )}

      {cameraOpen && (
        <div className="space-y-2 rounded-lg border border-slate-200 bg-slate-900 p-2">
          <video
            ref={videoRef}
            autoPlay
            playsInline
            muted
            className="w-full max-h-56 rounded object-cover"
          />
          <div className="flex justify-end gap-2">
            <Button type="button" size="sm" onClick={handleCapturePhoto}>
              <Camera className="h-3.5 w-3.5" />
              <span>Capturar fotografía</span>
            </Button>
          </div>
        </div>
      )}

      {previewUrl && selectedFile && (
        <div className="flex flex-col gap-3 sm:flex-row sm:items-start rounded-lg border border-slate-200 bg-white p-3">
          <img
            src={previewUrl}
            alt="Vista previa del producto capturado"
            className="h-20 w-20 rounded-lg object-cover border border-slate-200 shrink-0"
          />
          <div className="flex-1 min-w-0 space-y-2">
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <p className="text-xs font-medium text-slate-900 truncate">
                  {selectedFile.name}
                </p>
                <p className="text-xs text-slate-500 tabular-nums">
                  {Math.max(1, Math.round(selectedFile.size / 1024))} KB
                </p>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={isAnalyzing}
                  onClick={() => void runAnalysis(selectedFile)}
                >
                  {isAnalyzing ? 'Analizando...' : 'Reanalizar'}
                </Button>
                <button
                  type="button"
                  aria-label="Quitar fotografía"
                  onClick={handleReset}
                  className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 hover:text-red-700 cursor-pointer"
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              </div>
            </div>

            {isAnalyzing && (
              <div className="flex items-center gap-2 text-xs text-blue-700">
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
                <span>Validando imagen y extrayendo información con IA...</span>
              </div>
            )}

            {analyzeError && (
              <div className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
                {analyzeError}
              </div>
            )}

            {analysis && (
              <div
                className={`rounded-md border px-3 py-2 text-xs space-y-1.5 ${
                  analysis.isValidProductOrInvoice
                    ? 'border-emerald-200 bg-emerald-50 text-emerald-900'
                    : 'border-amber-200 bg-amber-50 text-amber-900'
                }`}
              >
                <div className="flex items-center justify-between gap-2 font-semibold">
                  <span className="flex items-center gap-1.5">
                    {analysis.isValidProductOrInvoice ? (
                      <CheckCircle2 className="h-3.5 w-3.5 text-emerald-700 shrink-0" />
                    ) : (
                      <AlertTriangle className="h-3.5 w-3.5 text-amber-700 shrink-0" />
                    )}
                    <span>
                      {SOURCE_LABELS[analysis.detectedSourceType]} · Confianza{' '}
                      {analysis.confidence}
                    </span>
                  </span>
                  <span className="tabular-nums">
                    {analysis.matchedFieldsCount} campos detectados
                  </span>
                </div>

                <p>{analysis.validationSummary}</p>

                {analysis.purchasePriceCop !== null && (
                  <p className="tabular-nums font-medium">
                    Valor detectado: {formatCop(analysis.purchasePriceCop)}
                  </p>
                )}

                {analysis.warnings.length > 0 && (
                  <ul className="list-disc pl-4 space-y-0.5">
                    {analysis.warnings.map((w, idx) => (
                      <li key={idx}>{w}</li>
                    ))}
                  </ul>
                )}
              </div>
            )}

            <label className="flex items-center gap-2 text-xs text-slate-700 cursor-pointer pt-0.5">
              <input
                type="checkbox"
                checked={saveAsDocument}
                onChange={(e) => onSaveAsDocumentChange(e.target.checked)}
                className="h-3.5 w-3.5 rounded border-slate-300 text-blue-700"
              />
              <span>
                Guardar también esta fotografía en la bóveda privada del producto
              </span>
            </label>
          </div>
        </div>
      )}
    </div>
  );
}
