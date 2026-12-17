"use client";
import { UserRole } from "@/app/interface/platform-api/user";

import WorkspaceHeader from "@/app/assignment/[id]/workspace/_components/workspace-header";
import WorkspaceHeaderActions from "@/app/assignment/[id]/workspace/_components/workspace-header-actions";
import Workspace from "@/app/assignment/[id]/workspace/_components/workspace";
import WorkspaceAgreement from "@/app/assignment/[id]/workspace/_components/workspace-agreement";
import { WorkspaceLoading } from "@/app/assignment/[id]/workspace/_components/workspace-loading";
import { WorkspaceRunPreviewDialog } from "@/app/assignment/[id]/workspace/_components/modals/workspace-run-preview-dialog";
import { WorkspaceSuspension } from "@/app/assignment/[id]/workspace/_components/workspace-suspension";
import { useWorkspaceCorrection } from "@/app/assignment/[id]/workspace/_hooks/use-workspace-correction";
import { useWorkspacePreview } from "@/app/assignment/[id]/workspace/_hooks/use-workspace-preview";
import { Route } from "@/app/routes";
import { useFetchAssignment } from "@/hooks/use-assignments";
import { useAuthContext } from "@/hooks/use-auth-context";
import { toast } from "@/hooks/use-toast";
import { Assignment } from "@/app/interface/platform-api/assignment";
import QueryErrorState from "@/components/shared/query-error-state";
import { isAxiosError } from "axios";
import { useParams, useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { earliestDate, isDeadlinePassed } from "@/utils/date";
import { useWorkspaceContext } from "./_providers/workspace-provider";

export default function Page() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const { user } = useAuthContext();
  const isSecurityExempt = user?.role === UserRole.ADMIN || user?.role === UserRole.TEACHER;
  const userId = user?.userId;
  const assignmentId = Number(id);
  const isInvalidAssignmentId =
    !Number.isInteger(assignmentId) || assignmentId <= 0;
  const handledUnavailableAssignmentRef = useRef<string | null>(null);
  const { securityAgreementAccepted, acceptSecurityAgreement } = useWorkspaceContext();
  const [resetWorkspaceAction, setResetWorkspaceAction] = useState<
    ((assignment?: Assignment) => Promise<void>) | null
  >(null);
  const [isResettingWorkspace, setIsResettingWorkspace] =
    useState<boolean>(false);
  const [isRefreshingAssignmentForClear, setIsRefreshingAssignmentForClear] =
    useState<boolean>(false);

  const handleResetWorkspaceReady = (
    resetAction: ((assignment?: Assignment) => Promise<void>) | null,
  ) => {
    setResetWorkspaceAction(() => resetAction);
  };

  const {
    data: assignmentData,
    isLoading: isLoadingAssignment,
    isFetching: isFetchingAssignment,
    isError: isAssignmentError,
    error: assignmentError,
    refetch: refetchAssignment,
  } = useFetchAssignment(assignmentId);

  useEffect(() => {
    if (assignmentData?.activityModuleId && assignmentData.activityModuleId !== 'eevee')
      window.location.replace(`/api/v1/platform/activities/assignments/${assignmentId}/launch/${encodeURIComponent(assignmentData.activityModuleId)}`);
  }, [assignmentData, assignmentId]);
  const isAssignmentNotFound = isAssignmentError && isAxiosError(assignmentError) && (assignmentError.response?.status ?? assignmentError.status) === 404;
  const isSuspendedResponse = isAssignmentError && isAxiosError(assignmentError) && (assignmentError.response?.status ?? assignmentError.status) === 423;

  const isAssignmentUnavailable = isInvalidAssignmentId || isAssignmentNotFound;

  useEffect(() => {
    if (
      !userId ||
      !isAssignmentUnavailable ||
      handledUnavailableAssignmentRef.current === id
    ) {
      return;
    }

    handledUnavailableAssignmentRef.current = id;

    toast({
      title: "Atividade indisponível",
      description:
        "A atividade não existe ou não está disponível para o seu usuário.",
      variant: "destructive",
    });


    setTimeout(() => {
      if (window.history.length > 1) {
        router.back();
        return;
      }

      router.replace(user?.role === UserRole.ADMIN ? Route.AdminAssignments : `/${Route.Classes}`);
    }, 2000)
  }, [id, isAssignmentUnavailable, router, user?.role, userId]);

  const handleClearWorkspace = async () => {
    if (!resetWorkspaceAction || !assignmentData) {
      return;
    }

    setIsRefreshingAssignmentForClear(true);
    try {
      const { data: freshAssignment } = await refetchAssignment({
        throwOnError: true,
      });

      if (!freshAssignment) {
        throw new Error("Dados da atividade estão vazios após recarregamento");
      }

      await resetWorkspaceAction(freshAssignment);
    } catch (error) {
      console.error(
        "Error refetching assignment before workspace reset:",
        error,
      );
      toast({
        title: "Falha ao limpar workspace",
        description:
          "Não foi possível buscar a versão mais recente da atividade.",
        variant: "destructive",
      });
    } finally {
      setIsRefreshingAssignmentForClear(false);
    }
  };

  // Correção
  const { isCorrectionInProgress, submitAssignment } = useWorkspaceCorrection({
    assignment: assignmentData,
    user: user ?? undefined,
  });

  // Preview
  const {
    closePreview,
    previewError,
    previewLoading,
    previewOpen,
    previewResult,
    isCancellingPreviewRun,
    showCancelledFeedback,
    runPreview,
  } = useWorkspacePreview({
    assignmentId: assignmentData?.id,
    userId,
    workerType: assignmentData?.workerType,
  });

  const handleAcceptAgreement = () => {
    acceptSecurityAgreement();
  };

  // Loading state
  if (assignmentData?.class && !(assignmentData.class.activityModules ?? ["eevee"]).includes(assignmentData.activityModuleId ?? "eevee")) return <p>O módulo desta atividade está desabilitado nesta disciplina. Consulte o professor.</p>;
  if (assignmentData?.activityModuleId && assignmentData.activityModuleId !== 'eevee') return <p>Abrindo o módulo desta atividade…</p>;
  if (isLoadingAssignment && !assignmentData) {
    return <WorkspaceLoading />;
  }

  if (!userId) {
    return <WorkspaceLoading />;
  }

  if (isAssignmentUnavailable) {
    return <WorkspaceLoading />;
  }

  if (!isSecurityExempt && isSuspendedResponse) {
    return <WorkspaceSuspension />;
  }

  if (isAssignmentError && !assignmentData) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-950 p-6">
        <QueryErrorState
          title="Não foi possível carregar a atividade"
          description="Ocorreu um erro ao buscar os dados da atividade. Tente novamente."
          onRetry={() => void refetchAssignment()}
          isRetrying={isFetchingAssignment}
          className="w-full max-w-xl"
        />
      </div>
    );
  }

  // Suspension check
  if (!isSecurityExempt && assignmentData?.currentUserAlertStatus?.suspended) {
    return <WorkspaceSuspension />;
  }

  const effectiveDueDate = earliestDate(assignmentData?.dueDate, assignmentData?.examAssignment?.exam?.dueDate);

  const isSubmissionClosed = Boolean(
    assignmentData &&
    user?.role !== UserRole.ADMIN &&
    isDeadlinePassed(effectiveDueDate),
  );

  if (
    user &&
    !isSecurityExempt &&
    assignmentData &&
    !securityAgreementAccepted
  ) {
    return (
      <WorkspaceAgreement
        title={assignmentData.title}
        onAccept={handleAcceptAgreement}
        assignmentId={assignmentData.id}
        userId={userId}
        alertPolicy={assignmentData.alertPolicy}
      />
    );
  }

  return (
    <div className="h-dvh min-w-0 text-foreground flex flex-col overflow-hidden">
      <WorkspaceHeader
        assignment={{
          title: assignmentData ? assignmentData.title : "",
          description: assignmentData ? assignmentData.description : "",
          startDate: assignmentData?.startDate,
          dueDate: effectiveDueDate,
        }}
        actions={
          <WorkspaceHeaderActions
            onRunClick={() => runPreview()}
            onSubmitClick={() => submitAssignment()}
            onClearClick={handleClearWorkspace}
            isRunningSync={previewLoading}
            isSubmittingCorrection={isCorrectionInProgress}
            isClearing={isResettingWorkspace || isRefreshingAssignmentForClear}
            canClear={Boolean(resetWorkspaceAction)}
            isSubmissionClosed={isSubmissionClosed}
          />
        }
      />

      <WorkspaceRunPreviewDialog
        open={previewOpen}
        loading={previewLoading}
        cancelling={isCancellingPreviewRun}
        cancelled={showCancelledFeedback}
        result={previewResult}
        error={previewError}
        onClose={async () => {
          await closePreview();
        }}
      />

      {assignmentData && user && (
        <Workspace
          assignment={assignmentData}
          user={user}
          onResetWorkspaceReady={handleResetWorkspaceReady}
          onResettingChange={setIsResettingWorkspace}
        />
      )}
    </div>
  );
}
