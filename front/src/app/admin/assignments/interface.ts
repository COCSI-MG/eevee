export interface AssignmentFormProps {
  existingAssignmentId?: number;
  initialClassId?: number;
}

export interface UpdateAssignmentPageProps {
  params: Promise<{
    id: string;
  }>;
}
