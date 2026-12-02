import * as React from 'react';
import { z } from 'zod';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link, useParams } from 'react-router-dom';
import { ArrowLeft, Download, FileUp, Plus, Trash2 } from 'lucide-react';
import { AppShell } from '../../components/layout/AppShell.tsx';
import { Button } from '../../components/ui/button.tsx';
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '../../components/ui/card.tsx';
import { Input } from '../../components/ui/input.tsx';
import { Label } from '../../components/ui/label.tsx';
import { Skeleton } from '../../components/ui/skeleton.tsx';
import { ApiError, apiRequest } from '../../lib/api-client.ts';
import { formatCop, formatDateCO } from '../../lib/utils.ts';
import { downloadPrivateDocument, formatBytes } from '../documents/DocumentAccessHelper.ts';
import {
  type CreateOrUpdateRepairInput,
  type TransitionServiceRequestInput,
  createOrUpdateRepairSchema,
  transitionServiceRequestSchema,
} from '../../../shared/schemas/service-requests.ts';
import type { ServiceRequestStatus } from '../../../shared/types/domain.ts';

interface ServiceRequestDetailResponse {
  serviceRequest: {
    id: number;
    ticketCode: string;
    requestType: string;
    priority: string;
    status: ServiceRequestStatus;
    issueTitle: string;
    issueDescription: string;
    requestedAt: string;
    receivedAt: string | null;
    closedAt: string | null;
  };
  product: {
    id: number;
    name: string;
    brand: string;
    model: string;
    serialNumber: string | null;
    status: string;
    categoryName: string;
  };
  warranty: {
    id: number;
    warrantyType: string;
    providerName: string;
    effectiveEndDate: string;
    extendedDaysByRepair: number;
    status: string;
  } | null;
  serviceCenter: { id: number; name: string; city: string } | null;
  assignedCompany: { id: number; tradeName: string; nit: string } | null;
  requester: { id: number; fullName: string; city: string | null };
  history: Array<{
    id: number;
    fromStatus: string | null;
    toStatus: string;
    note: string;
    isPublicToConsumer: boolean;
    createdAt: string;
    changedByName: string;
  }>;
  repairs: Array<{
    id: number;
    repairCode: string;
    diagnosis: string;
    workPerformed: string;
    partsReplaced: Array<{ name: string; quantity: number; unitCostCop: number }>;
    isCoveredByWarranty: boolean;
    warrantyDecisionReason: string | null;
    laborCostCop: number;
    partsCostCop: number;
    totalCostCop: number;
    startedAt: string;
    completedAt: string | null;
    technicianName: string;
    serviceCenterName: string;
  }>;
  documents: Array<{
    id: number;
    documentType: string;
    fileName: string;
    sizeBytes: number;
    uploadedByName: string;
    createdAt: string;
  }>;
  permissions: {
    availableTransitions: ServiceRequestStatus[];
    canAssignCenter: boolean;
    canRecordRepair: boolean;
    canUploadEvidence: boolean;
  };
}

interface DirectoryCompany {
  id: number;
  tradeName: string;
  serviceCenters: Array<{ id: number; name: string; city: string }>;
}

export function ServiceRequestDetailPage() {
  const { id } = useParams();
  const queryClient = useQueryClient();

  const [actionError, setActionError] = React.useState<string | null>(null);
  const [selectedCenterId, setSelectedCenterId] = React.useState('');

  const [evidenceType, setEvidenceType] = React.useState('EVIDENCIA_REPARACION');
  const [evidenceFile, setEvidenceFile] = React.useState<File | null>(null);

  const [partsDraft, setPartsDraft] = React.useState<
    Array<{ name: string; quantity: number; unitCostCop: number }>
  >([]);

  const detailQuery = useQuery({
    queryKey: ['service-requests', 'detail', id],
    queryFn: () =>
      apiRequest<ServiceRequestDetailResponse>(`/service-requests/${id}`),
    enabled: Boolean(id),
  });

  const directoryQuery = useQuery({
    queryKey: ['companies', 'directory'],
    queryFn: () => apiRequest<{ items: DirectoryCompany[] }>('/companies/directory'),
    enabled: Boolean(detailQuery.data?.permissions.canAssignCenter),
  });

  const serviceCenters = React.useMemo(() => {
    const companies = directoryQuery.data?.items || [];
    return companies.flatMap((c) =>
      (c.serviceCenters || []).map((sc) => ({
        id: sc.id,
        label: `${c.tradeName} — ${sc.name} (${sc.city})`,
      }))
    );
  }, [directoryQuery.data]);

  const availableTransitions =
    detailQuery.data?.permissions.availableTransitions || [];

  const transitionForm = useForm<
    z.input<typeof transitionServiceRequestSchema>,
    unknown,
    TransitionServiceRequestInput
  >({
    resolver: zodResolver(transitionServiceRequestSchema),
    values: {
      toStatus: availableTransitions[0] || 'EN_REVISION',
      note: '',
      isPublicToConsumer: true,
    },
  });

  const repairForm = useForm<
    z.input<typeof createOrUpdateRepairSchema>,
    unknown,
    CreateOrUpdateRepairInput
  >({
    resolver: zodResolver(createOrUpdateRepairSchema),
    defaultValues: {
      diagnosis: '',
      workPerformed: '',
      partsReplaced: [],
      isCoveredByWarranty: true,
      warrantyDecisionReason: '',
      laborCostCop: 0,
      partsCostCop: 0,
      markCompleted: false,
    },
  });

  const assignMutation = useMutation({
    mutationFn: (serviceCenterId: number) =>
      apiRequest(`/service-requests/${id}/assign`, {
        method: 'PATCH',
        body: JSON.stringify({ serviceCenterId }),
      }),
    onSuccess: () => {
      setActionError(null);
      void queryClient.invalidateQueries({ queryKey: ['service-requests'] });
    },
    onError: (err) => {
      setActionError(
        err instanceof ApiError ? err.message : 'No se pudo asignar el centro.'
      );
    },
  });

  const transitionMutation = useMutation({
    mutationFn: (payload: TransitionServiceRequestInput) =>
      apiRequest(`/service-requests/${id}/transition`, {
        method: 'POST',
        body: JSON.stringify(payload),
      }),
    onSuccess: () => {
      setActionError(null);
      transitionForm.reset();
      void queryClient.invalidateQueries({ queryKey: ['service-requests'] });
      void queryClient.invalidateQueries({ queryKey: ['products'] });
      void queryClient.invalidateQueries({ queryKey: ['warranties'] });
      void queryClient.invalidateQueries({ queryKey: ['notifications'] });
    },
    onError: (err) => {
      setActionError(
        err instanceof ApiError
          ? err.message
          : 'No fue posible actualizar el estado.'
      );
    },
  });

  const repairMutation = useMutation({
    mutationFn: (payload: CreateOrUpdateRepairInput) =>
      apiRequest(`/service-requests/${id}/repairs`, {
        method: 'POST',
        body: JSON.stringify(payload),
      }),
    onSuccess: () => {
      setActionError(null);
      repairForm.reset();
      setPartsDraft([]);
      void queryClient.invalidateQueries({ queryKey: ['service-requests'] });
      void queryClient.invalidateQueries({ queryKey: ['products'] });
      void queryClient.invalidateQueries({ queryKey: ['warranties'] });
      void queryClient.invalidateQueries({ queryKey: ['notifications'] });
    },
    onError: (err) => {
      setActionError(
        err instanceof ApiError
          ? err.message
          : 'No fue posible registrar el informe técnico.'
      );
    },
  });

  const uploadEvidenceMutation = useMutation({
    mutationFn: async () => {
      if (!detailQuery.data || !evidenceFile) {
        throw new Error('Selecciona un archivo de evidencia válido.');
      }
      const fd = new FormData();
      fd.append('productId', String(detailQuery.data.product.id));
      fd.append('serviceRequestId', String(detailQuery.data.serviceRequest.id));
      fd.append('documentType', evidenceType);
      fd.append('file', evidenceFile);
      return apiRequest('/documents', { method: 'POST', body: fd });
    },
    onSuccess: () => {
      setActionError(null);
      setEvidenceFile(null);
      void queryClient.invalidateQueries({ queryKey: ['service-requests'] });
      void queryClient.invalidateQueries({ queryKey: ['documents'] });
    },
    onError: (err) => {
      setActionError(
        err instanceof ApiError || err instanceof Error
          ? err.message
          : 'Error al adjuntar evidencia.'
      );
    },
  });

  const detail = detailQuery.data;

  return (
    <AppShell
      breadcrumb={`GARANTÍA360 / Servicio técnico / ${
        detail?.serviceRequest.ticketCode || 'Detalle'
      }`}
      actions={
        <Link to="/app/solicitudes">
          <Button variant="outline" size="sm">
            <ArrowLeft className="h-4 w-4" />
            <span>Volver</span>
          </Button>
        </Link>
      }
    >
      {detailQuery.isLoading ? (
        <div className="max-w-6xl space-y-4">
          <Skeleton className="h-24 w-full rounded-xl" />
          <Skeleton className="h-64 w-full rounded-xl" />
        </div>
      ) : detailQuery.isError || !detail ? (
        <Card className="max-w-2xl bg-white">
          <CardContent className="py-8 text-sm text-red-700">
            No tienes permisos para ver esta solicitud o el radicado no existe.
          </CardContent>
        </Card>
      ) : (
        <div className="max-w-6xl space-y-6">
          <div className="flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
            <div>
              <p className="font-mono text-xs font-medium text-slate-500">
                {detail.serviceRequest.ticketCode} ·{' '}
                {detail.serviceRequest.requestType.replace(/_/g, ' ')} · Prioridad{' '}
                {detail.serviceRequest.priority}
              </p>
              <h1 className="mt-1 font-display text-2xl font-bold tracking-tight text-slate-900">
                {detail.serviceRequest.issueTitle}
              </h1>
              <p className="mt-1 text-sm text-slate-600">
                <Link
                  to={`/app/productos/${detail.product.id}`}
                  className="font-medium text-blue-700 hover:underline"
                >
                  {detail.product.name} ({detail.product.brand} {detail.product.model})
                </Link>{' '}
                · Solicitante: {detail.requester.fullName}
              </p>
            </div>
            <div className="text-left sm:text-right">
              <p className="text-xs text-slate-500">Estado actual</p>
              <p className="text-base font-bold text-blue-700">
                {detail.serviceRequest.status.replace(/_/g, ' ')}
              </p>
            </div>
          </div>

          {actionError && (
            <div
              role="alert"
              className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700"
            >
              {actionError}
            </div>
          )}

          <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
            {/* Left column: Context, Assignment, Transitions, Evidence */}
            <div className="lg:col-span-5 space-y-6">
              <Card className="bg-white">
                <CardHeader>
                  <CardTitle className="text-base">Detalle del caso</CardTitle>
                </CardHeader>
                <CardContent className="space-y-3 text-sm">
                  <p className="text-slate-700 leading-relaxed">
                    {detail.serviceRequest.issueDescription}
                  </p>
                  <div className="border-t border-slate-100 pt-3 space-y-2 text-xs">
                    <div className="flex justify-between">
                      <span className="text-slate-500">Radicación</span>
                      <span className="tabular-nums text-slate-900">
                        {formatDateCO(detail.serviceRequest.requestedAt)}
                      </span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-slate-500">Centro técnico</span>
                      <span className="text-slate-900">
                        {detail.serviceCenter
                          ? `${detail.serviceCenter.name} (${detail.serviceCenter.city})`
                          : detail.assignedCompany?.tradeName || 'Sin asignar'}
                      </span>
                    </div>
                    {detail.warranty && (
                      <div className="flex justify-between">
                        <span className="text-slate-500">Garantía vinculada</span>
                        <span className="text-slate-900">
                          {detail.warranty.warrantyType} · {detail.warranty.status.replace(/_/g, ' ')}
                        </span>
                      </div>
                    )}
                  </div>
                </CardContent>
              </Card>

              {detail.permissions.canAssignCenter &&
                !['CERRADA', 'RECHAZADA', 'CANCELADA'].includes(
                  detail.serviceRequest.status
                ) && (
                  <Card className="bg-white">
                    <CardHeader>
                      <CardTitle className="text-base">
                        Asignar centro de servicio
                      </CardTitle>
                    </CardHeader>
                    <CardContent className="space-y-3">
                      <select
                        aria-label="Seleccionar centro de servicio"
                        value={selectedCenterId}
                        onChange={(e) => setSelectedCenterId(e.target.value)}
                        className="flex h-10 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900"
                      >
                        <option value="">Selecciona sede técnica</option>
                        {serviceCenters.map((sc) => (
                          <option key={sc.id} value={sc.id}>
                            {sc.label}
                          </option>
                        ))}
                      </select>
                      <Button
                        type="button"
                        size="sm"
                        disabled={!selectedCenterId || assignMutation.isPending}
                        onClick={() =>
                          assignMutation.mutate(Number(selectedCenterId))
                        }
                      >
                        {assignMutation.isPending ? 'Asignando...' : 'Asignar sede'}
                      </Button>
                    </CardContent>
                  </Card>
                )}

              {availableTransitions.length > 0 && (
                <Card className="bg-white">
                  <CardHeader>
                    <CardTitle className="text-base">Actualizar estado</CardTitle>
                  </CardHeader>
                  <CardContent>
                    <form
                      onSubmit={transitionForm.handleSubmit((values) =>
                        transitionMutation.mutate(values)
                      )}
                      className="space-y-3"
                    >
                      <div className="space-y-1.5">
                        <Label htmlFor="tr-status">Nuevo estado</Label>
                        <select
                          id="tr-status"
                          {...transitionForm.register('toStatus')}
                          className="flex h-10 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900"
                        >
                          {availableTransitions.map((s) => (
                            <option key={s} value={s}>
                              {s.replace(/_/g, ' ')}
                            </option>
                          ))}
                        </select>
                      </div>
                      <div className="space-y-1.5">
                        <Label htmlFor="tr-note">Observación de trazabilidad</Label>
                        <textarea
                          id="tr-note"
                          rows={2}
                          placeholder="Indica el avance, recepción o motivo de cierre..."
                          {...transitionForm.register('note')}
                          className="flex w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900"
                        />
                      </div>
                      <Button
                        type="submit"
                        size="sm"
                        disabled={transitionMutation.isPending}
                      >
                        {transitionMutation.isPending
                          ? 'Actualizando...'
                          : 'Registrar cambio de estado'}
                      </Button>
                    </form>
                  </CardContent>
                </Card>
              )}

              {/* Evidences tied to ticket */}
              <Card className="bg-white">
                <CardHeader>
                  <CardTitle className="text-base">Evidencias del caso</CardTitle>
                  <CardDescription>
                    Fotografías de ingreso, actas de entrega o informes técnicos privados.
                  </CardDescription>
                </CardHeader>
                <CardContent className="space-y-4">
                  {detail.documents.length === 0 ? (
                    <p className="text-xs text-slate-500">
                      No hay evidencias adjuntas a esta solicitud todavía.
                    </p>
                  ) : (
                    <div className="space-y-2">
                      {detail.documents.map((doc) => (
                        <div
                          key={doc.id}
                          className="flex items-center justify-between gap-2 rounded-lg border border-slate-200 px-3 py-2 text-xs"
                        >
                          <div className="min-w-0">
                            <p className="font-medium text-slate-900 truncate">
                              {doc.fileName}
                            </p>
                            <p className="text-slate-500">
                              {doc.documentType.replace(/_/g, ' ')} ·{' '}
                              {formatBytes(doc.sizeBytes)}
                            </p>
                          </div>
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            onClick={() => void downloadPrivateDocument(doc.id)}
                          >
                            <Download className="h-3.5 w-3.5" />
                          </Button>
                        </div>
                      ))}
                    </div>
                  )}

                  {detail.permissions.canUploadEvidence && (
                    <form
                      onSubmit={(e) => {
                        e.preventDefault();
                        uploadEvidenceMutation.mutate();
                      }}
                      className="space-y-2 border-t border-slate-100 pt-3"
                    >
                      <select
                        aria-label="Tipo de evidencia"
                        value={evidenceType}
                        onChange={(e) => setEvidenceType(e.target.value)}
                        className="flex h-9 w-full rounded-lg border border-slate-300 bg-white px-3 text-xs text-slate-900"
                      >
                        <option value="EVIDENCIA_INGRESO">Evidencia de ingreso</option>
                        <option value="EVIDENCIA_REPARACION">
                          Evidencia de reparación
                        </option>
                        <option value="ACTA_ENTREGA">Acta de entrega</option>
                        <option value="OTRO">Otro soporte técnico</option>
                      </select>
                      <Input
                        type="file"
                        accept=".pdf,.jpg,.jpeg,.png,.webp"
                        onChange={(e) =>
                          setEvidenceFile(e.target.files?.[0] || null)
                        }
                      />
                      <Button
                        type="submit"
                        variant="outline"
                        size="sm"
                        disabled={!evidenceFile || uploadEvidenceMutation.isPending}
                      >
                        <FileUp className="h-3.5 w-3.5" />
                        <span>
                          {uploadEvidenceMutation.isPending
                            ? 'Subiendo...'
                            : 'Adjuntar evidencia'}
                        </span>
                      </Button>
                    </form>
                  )}
                </CardContent>
              </Card>
            </div>

            {/* Right column: Workshop repair execution, repairs log, history */}
            <div className="lg:col-span-7 space-y-6">
              {detail.permissions.canRecordRepair &&
                !['CERRADA', 'RECHAZADA', 'CANCELADA'].includes(
                  detail.serviceRequest.status
                ) && (
                  <Card className="bg-white">
                    <CardHeader>
                      <CardTitle className="text-base">
                        Registrar diagnóstico y reparación técnica
                      </CardTitle>
                      <CardDescription>
                        Al marcar la reparación como completada bajo garantía, se
                        extenderá automáticamente la vigencia por los días en taller
                        (Ley 1480 Art. 9).
                      </CardDescription>
                    </CardHeader>
                    <CardContent>
                      <form
                        onSubmit={repairForm.handleSubmit((values) =>
                          repairMutation.mutate({
                            ...values,
                            partsReplaced: partsDraft,
                          })
                        )}
                        className="space-y-4"
                      >
                        <div className="space-y-1.5">
                          <Label htmlFor="rep-diag">Diagnóstico técnico</Label>
                          <textarea
                            id="rep-diag"
                            rows={2}
                            {...repairForm.register('diagnosis')}
                            className="flex w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900"
                          />
                        </div>

                        <div className="space-y-1.5">
                          <Label htmlFor="rep-work">Trabajo realizado</Label>
                          <textarea
                            id="rep-work"
                            rows={2}
                            {...repairForm.register('workPerformed')}
                            className="flex w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900"
                          />
                        </div>

                        <div className="space-y-2 rounded-lg border border-slate-200 p-3">
                          <div className="flex items-center justify-between">
                            <span className="text-xs font-semibold text-slate-700">
                              Repuestos reemplazados
                            </span>
                            <Button
                              type="button"
                              variant="outline"
                              size="sm"
                              onClick={() =>
                                setPartsDraft((prev) => [
                                  ...prev,
                                  { name: '', quantity: 1, unitCostCop: 0 },
                                ])
                              }
                            >
                              <Plus className="h-3.5 w-3.5" />
                              <span>Agregar repuesto</span>
                            </Button>
                          </div>
                          {partsDraft.map((part, idx) => (
                            <div
                              key={idx}
                              className="grid grid-cols-12 gap-2 items-center"
                            >
                              <Input
                                className="col-span-6 h-9 text-xs"
                                placeholder="Nombre repuesto"
                                value={part.name}
                                onChange={(e) => {
                                  const next = [...partsDraft];
                                  next[idx] = { ...part, name: e.target.value };
                                  setPartsDraft(next);
                                }}
                              />
                              <Input
                                className="col-span-2 h-9 text-xs"
                                type="number"
                                min={1}
                                value={part.quantity}
                                onChange={(e) => {
                                  const next = [...partsDraft];
                                  next[idx] = {
                                    ...part,
                                    quantity: Number(e.target.value || 1),
                                  };
                                  setPartsDraft(next);
                                }}
                              />
                              <Input
                                className="col-span-3 h-9 text-xs"
                                type="number"
                                min={0}
                                placeholder="Valor unit. COP"
                                value={part.unitCostCop}
                                onChange={(e) => {
                                  const next = [...partsDraft];
                                  next[idx] = {
                                    ...part,
                                    unitCostCop: Number(e.target.value || 0),
                                  };
                                  setPartsDraft(next);
                                }}
                              />
                              <button
                                type="button"
                                aria-label="Quitar repuesto"
                                onClick={() =>
                                  setPartsDraft((prev) =>
                                    prev.filter((_, i) => i !== idx)
                                  )
                                }
                                className="col-span-1 flex justify-center text-red-600 cursor-pointer"
                              >
                                <Trash2 className="h-4 w-4" />
                              </button>
                            </div>
                          ))}
                        </div>

                        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                          <div className="space-y-1.5">
                            <Label htmlFor="rep-labor">Mano de obra (COP)</Label>
                            <Input
                              id="rep-labor"
                              type="number"
                              min={0}
                              {...repairForm.register('laborCostCop')}
                            />
                          </div>
                          <div className="space-y-1.5">
                            <Label htmlFor="rep-reason">
                              Concepto de cobertura
                            </Label>
                            <Input
                              id="rep-reason"
                              placeholder="Ej. Defecto cubierto por garantía legal"
                              {...repairForm.register('warrantyDecisionReason')}
                            />
                          </div>
                        </div>

                        <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                          <label className="flex items-center gap-2 text-sm text-slate-700 cursor-pointer">
                            <input
                              type="checkbox"
                              {...repairForm.register('isCoveredByWarranty')}
                              className="h-4 w-4 rounded border-slate-300 text-blue-700"
                            />
                            <span>Cubierto por garantía (costo $0 al consumidor)</span>
                          </label>
                          <label className="flex items-center gap-2 text-sm font-medium text-emerald-700 cursor-pointer">
                            <input
                              type="checkbox"
                              {...repairForm.register('markCompleted')}
                              className="h-4 w-4 rounded border-slate-300 text-emerald-700"
                            />
                            <span>Marcar reparación completada</span>
                          </label>
                        </div>

                        <Button
                          type="submit"
                          disabled={repairMutation.isPending}
                        >
                          {repairMutation.isPending
                            ? 'Guardando informe...'
                            : 'Guardar informe técnico'}
                        </Button>
                      </form>
                    </CardContent>
                  </Card>
                )}

              <Card className="bg-white">
                <CardHeader>
                  <CardTitle className="text-base">
                    Órdenes de reparación ejecutadas
                  </CardTitle>
                </CardHeader>
                <CardContent className="space-y-4">
                  {detail.repairs.length === 0 ? (
                    <p className="text-sm text-slate-500">
                      Aún no se han registrado informes de reparación para este caso.
                    </p>
                  ) : (
                    detail.repairs.map((rep) => (
                      <div
                        key={rep.id}
                        className="rounded-lg border border-slate-200 p-4 space-y-2 text-sm"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-mono text-xs font-semibold text-slate-900">
                            {rep.repairCode} · {rep.serviceCenterName}
                          </span>
                          <span className="text-xs font-semibold text-emerald-700">
                            {rep.completedAt ? 'Completada' : 'En progreso'}
                          </span>
                        </div>
                        <p className="text-xs text-slate-700">
                          <strong>Diagnóstico:</strong> {rep.diagnosis}
                        </p>
                        <p className="text-xs text-slate-700">
                          <strong>Trabajo realizado:</strong> {rep.workPerformed}
                        </p>
                        {rep.partsReplaced.length > 0 && (
                          <p className="text-xs text-slate-600">
                            <strong>Repuestos:</strong>{' '}
                            {rep.partsReplaced
                              .map((p) => `${p.quantity}x ${p.name}`)
                              .join(', ')}
                          </p>
                        )}
                        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-2 text-xs text-slate-500 tabular-nums">
                          <span>Técnico: {rep.technicianName}</span>
                          <span>
                            Total cobrado:{' '}
                            {rep.isCoveredByWarranty
                              ? '$0 (Garantía)'
                              : formatCop(rep.totalCostCop)}
                          </span>
                        </div>
                      </div>
                    ))
                  )}
                </CardContent>
              </Card>

              <Card className="bg-white">
                <CardHeader>
                  <CardTitle className="text-base">
                    Línea de tiempo del ticket
                  </CardTitle>
                </CardHeader>
                <CardContent className="space-y-3">
                  {detail.history.map((ev) => (
                    <div
                      key={ev.id}
                      className="flex items-start justify-between gap-4 border-b border-slate-100 pb-3 last:border-0 last:pb-0"
                    >
                      <div>
                        <p className="text-sm font-medium text-slate-900">
                          {ev.fromStatus
                            ? `${ev.fromStatus.replace(/_/g, ' ')} → ${ev.toStatus.replace(/_/g, ' ')}`
                            : ev.toStatus.replace(/_/g, ' ')}
                        </p>
                        <p className="text-xs text-slate-600">{ev.note}</p>
                        <p className="mt-1 text-xs text-slate-400">
                          Por {ev.changedByName}
                        </p>
                      </div>
                      <span className="text-xs tabular-nums text-slate-500 whitespace-nowrap">
                        {formatDateCO(ev.createdAt)}
                      </span>
                    </div>
                  ))}
                </CardContent>
              </Card>
            </div>
          </div>
        </div>
      )}
    </AppShell>
  );
}
