export function EmptyState({ message }: { message: string }) {
  return (
    <div className="empty" role="status">
      {message}
    </div>
  );
}
