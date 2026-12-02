import * as React from 'react';
import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { ArrowRight, ShieldCheck } from 'lucide-react';
import { apiRequest } from '../../lib/api-client.ts';
import { PublicNavbar } from '../../components/layout/PublicNavbar.tsx';
import { Button } from '../../components/ui/button.tsx';
import { Card, CardContent, CardHeader, CardTitle } from '../../components/ui/card.tsx';
import { Skeleton } from '../../components/ui/skeleton.tsx';

interface CategoryItem {
  id: number;
  name: string;
  slug: string;
  description: string | null;
  defaultWarrantyMonths: number;
  maintenanceIntervalDays: number | null;
}

const WORKFLOW_STEPS = [
  {
    index: '01',
    title: 'Registra tu producto y factura',
    summary:
      'Guarda seriales, valores en COP, fechas de compra y respaldos privados de facturas electrónicas en segundos.',
  },
  {
    index: '02',
    title: 'Controla vigencias y mantenimientos',
    summary:
      'Visualiza garantías legales y extendidas, recibe alertas preventivas y conserva cada mantenimiento documentado.',
  },
  {
    index: '03',
    title: 'Radica solicitudes con talleres reales',
    summary:
      'Conecta con comercios y centros de servicio técnico autorizados con trazabilidad completa por estado.',
  },
  {
    index: '04',
    title: 'Suspensión automática por reparación',
    summary:
      'Conforme al Estatuto del Consumidor colombiano, los días en taller por garantía extienden la cobertura vigente.',
  },
];

const ROLE_CARDS = [
  {
    kicker: 'Consumidores en Colombia',
    title: 'Portafolio personal de bienes y facturas',
    detail:
      'Centraliza electrodomésticos, tecnología y vehículos en un solo historial auditable, evitando perder facturas térmicas o certificados físicos.',
    metrics: 'Respaldo privado · Alertas de vencimiento · Trazabilidad completa',
  },
  {
    kicker: 'Comercios y distribuidores',
    title: 'Posventa ordenada por sucursal',
    detail:
      'Asocia ventas y garantías a consumidores autorizados, gestiona reclamaciones por tienda y mide tasas de retorno por marca.',
    metrics: 'Control por NIT · Sedes múltiples · Indicadores posventa',
  },
  {
    kicker: 'Centros de servicio técnico',
    title: 'Diagnósticos, repuestos y evidencias',
    detail:
      'Recibe tickets asignados, documenta diagnósticos cubiertos o fuera de garantía y adjunta actas de entrega con soporte fotográfico.',
    metrics: 'Flujo de estados · Evidencia técnica · Historial inmutable',
  },
];

export function LandingPage() {
  const [imageError, setImageError] = React.useState(false);

  const categoriesQuery = useQuery({
    queryKey: ['public', 'categories'],
    queryFn: () => apiRequest<{ items: CategoryItem[] }>('/catalogs/categories'),
  });

  return (
    <div className="min-h-screen flex flex-col bg-slate-50 text-slate-900">
      <PublicNavbar />

      <main className="flex-1">
        {/* Hero Split Section */}
        <section className="border-b border-slate-200 bg-white">
          <div className="mx-auto max-w-7xl px-4 py-14 sm:px-6 lg:px-8 lg:py-20">
            <div className="grid grid-cols-1 items-stretch gap-10 lg:grid-cols-12">
              <div className="flex flex-col justify-center lg:col-span-6">
                <p className="text-xs font-medium text-slate-500">
                  Plataforma posventa para Colombia · Ley 1480 y Ley 1581
                </p>
                <h1 className="mt-4 font-display text-4xl font-bold tracking-tight text-slate-900 sm:text-5xl text-balance">
                  Todas tus facturas, garantías y reparaciones en un expediente confiable.
                </h1>
                <p className="mt-5 max-w-xl text-base leading-relaxed text-slate-600">
                  GARANTÍA360 conecta a consumidores, comercios y centros de servicio técnico en
                  Colombia para registrar productos, proteger documentos privados y gestionar cada
                  reclamación posventa con trazabilidad verificable.
                </p>

                <div className="mt-8 flex flex-wrap items-center gap-4">
                  <Link to="/registro">
                    <Button size="lg">
                      Crear cuenta gratuita
                      <ArrowRight className="h-4 w-4" />
                    </Button>
                  </Link>
                  <Link to="/login">
                    <Button variant="outline" size="lg">
                      Ingresar al panel
                    </Button>
                  </Link>
                </div>

                <div className="mt-8 flex flex-wrap items-center gap-3 text-xs text-slate-500">
                  <span>Documentos privados cifrados</span>
                  <span aria-hidden="true">·</span>
                  <span>Cálculo automático en COP</span>
                  <span aria-hidden="true">·</span>
                  <span>Control multi-empresa por NIT</span>
                </div>
              </div>

              <div className="lg:col-span-6">
                <div className="relative h-full min-h-[300px] overflow-hidden rounded-xl border border-slate-200 bg-slate-100">
                  {!imageError ? (
                    <img
                      src="/src/assets/images/hero_garantia_colombia_1796230634098.jpg"
                      alt="Centro de atención posventa y registro digital de garantías en Colombia"
                      referrerPolicy="no-referrer"
                      onError={() => setImageError(true)}
                      className="h-full w-full object-cover"
                    />
                  ) : (
                    <div className="flex h-full min-h-[300px] flex-col items-center justify-center bg-gradient-to-br from-slate-100 to-blue-50 p-8 text-center">
                      <ShieldCheck className="h-12 w-12 text-blue-700" />
                      <p className="mt-4 font-display text-lg font-semibold text-slate-900">
                        Expediente Digital de Garantías
                      </p>
                      <p className="mt-1 max-w-sm text-sm text-slate-600">
                        Control centralizado para consumidores, tiendas y talleres técnicos.
                      </p>
                    </div>
                  )}
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* Workflow Section */}
        <section id="flujo" className="mx-auto max-w-7xl px-4 py-16 sm:px-6 lg:px-8">
          <div className="max-w-2xl">
            <h2 className="font-display text-2xl font-bold tracking-tight text-slate-900 sm:text-3xl text-balance">
              Un flujo único desde la compra hasta el cierre técnico
            </h2>
            <p className="mt-3 text-base text-slate-600">
              Cada etapa queda registrada en la línea de tiempo del producto sin depender de
              papeles sueltos ni chats informales.
            </p>
          </div>

          <div className="mt-10 grid grid-cols-1 gap-6 md:grid-cols-2 lg:grid-cols-4">
            {WORKFLOW_STEPS.map((step) => (
              <Card key={step.index} className="bg-white">
                <CardHeader>
                  <span className="font-mono text-xs font-semibold text-blue-700 tabular-nums">
                    {step.index}
                  </span>
                  <CardTitle className="mt-2 text-base">{step.title}</CardTitle>
                </CardHeader>
                <CardContent>
                  <p className="text-sm leading-relaxed text-slate-600">{step.summary}</p>
                </CardContent>
              </Card>
            ))}
          </div>
        </section>

        {/* Roles Section */}
        <section id="roles" className="border-y border-slate-200 bg-white py-16">
          <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
            <div className="max-w-2xl">
              <h2 className="font-display text-2xl font-bold tracking-tight text-slate-900 sm:text-3xl text-balance">
                Diseñado para los tres actores de la garantía en Colombia
              </h2>
              <p className="mt-3 text-base text-slate-600">
                Permisos separados por rol y aislamiento estricto entre empresas para proteger los
                documentos personales del consumidor.
              </p>
            </div>

            <div className="mt-10 grid grid-cols-1 gap-6 lg:grid-cols-3">
              {ROLE_CARDS.map((card) => (
                <Card key={card.kicker} className="bg-slate-50/50">
                  <CardHeader>
                    <p className="text-xs font-medium text-blue-700">{card.kicker}</p>
                    <CardTitle className="mt-1">{card.title}</CardTitle>
                  </CardHeader>
                  <CardContent className="space-y-4">
                    <p className="text-sm leading-relaxed text-slate-600">{card.detail}</p>
                    <p className="border-t border-slate-200 pt-3 text-xs text-slate-500">
                      {card.metrics}
                    </p>
                  </CardContent>
                </Card>
              ))}
            </div>
          </div>
        </section>

        {/* Live Categories from PostgreSQL */}
        <section id="categorias" className="mx-auto max-w-7xl px-4 py-16 sm:px-6 lg:px-8">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
            <div>
              <h2 className="font-display text-2xl font-bold tracking-tight text-slate-900 sm:text-3xl">
                Categorías configuradas en plataforma
              </h2>
              <p className="mt-2 text-base text-slate-600">
                Vigencias legales predeterminadas e intervalos recomendados de mantenimiento.
              </p>
            </div>
            <Link to="/registro">
              <Button variant="outline" size="sm">
                Registrar mi primer producto
              </Button>
            </Link>
          </div>

          <div className="mt-8">
            {categoriesQuery.isLoading ? (
              <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
                {Array.from({ length: 6 }).map((_, idx) => (
                  <Skeleton key={idx} className="h-28 w-full rounded-xl" />
                ))}
              </div>
            ) : categoriesQuery.isError ? (
              <Card>
                <CardContent className="py-6 text-sm text-red-700">
                  No fue posible cargar el catálogo de categorías en este momento.
                </CardContent>
              </Card>
            ) : (
              <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
                {(categoriesQuery.data?.items || []).map((cat) => (
                  <Card key={cat.id} className="bg-white">
                    <CardHeader className="pb-3">
                      <CardTitle className="text-base">{cat.name}</CardTitle>
                    </CardHeader>
                    <CardContent className="space-y-3">
                      <p className="text-sm text-slate-600">
                        {cat.description || 'Categoría habilitada para cobertura y seguimiento.'}
                      </p>
                      <div className="flex items-center gap-2 text-xs text-slate-500 tabular-nums">
                        <span>Garantía base: {cat.defaultWarrantyMonths} meses</span>
                        {cat.maintenanceIntervalDays && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span>Revisión cada {cat.maintenanceIntervalDays} días</span>
                          </>
                        )}
                      </div>
                    </CardContent>
                  </Card>
                ))}
              </div>
            )}
          </div>
        </section>

        {/* Normativa Colombia */}
        <section id="normativa" className="border-t border-slate-200 bg-white py-14">
          <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
            <div className="grid grid-cols-1 gap-8 lg:grid-cols-12 lg:items-center">
              <div className="lg:col-span-8">
                <h2 className="font-display text-2xl font-bold tracking-tight text-slate-900">
                  Alineado con la realidad comercial y regulatoria colombiana
                </h2>
                <p className="mt-3 text-sm leading-relaxed text-slate-600">
                  La plataforma contempla la suspensión del término de garantía mientras el bien
                  permanece en reparación (Ley 1480 de 2011) y exige autorización expresa para que
                  comercios o centros técnicos accedan a facturas o datos personales del titular
                  (Ley 1581 de 2012).
                </p>
              </div>
              <div className="lg:col-span-4 lg:flex lg:justify-end">
                <Link to="/registro">
                  <Button size="lg">Comenzar en GARANTÍA360</Button>
                </Link>
              </div>
            </div>
          </div>
        </section>
      </main>

      <footer className="border-t border-slate-200 bg-slate-50 py-8">
        <div className="mx-auto flex max-w-7xl flex-col gap-4 px-4 text-xs text-slate-500 sm:flex-row sm:items-center sm:justify-between sm:px-6 lg:px-8">
          <p className="font-medium text-slate-700">
            GARANTÍA360 · Plataforma SaaS de Garantías y Posventa en Colombia
          </p>
          <div className="flex items-center gap-6">
            <Link to="/login" className="hover:text-slate-900">
              Iniciar sesión
            </Link>
            <Link to="/registro" className="hover:text-slate-900">
              Crear cuenta
            </Link>
          </div>
        </div>
      </footer>
    </div>
  );
}
