/** An error of a mail, as a log line may hold it: every mail address is taken out (famcircle#229, Do 10). */
export function mailErrorText(error: unknown): string {
  const text = error instanceof Error ? `${error.name}: ${error.message}` : String(error);
  return text.replace(/[^\s@<>"'(),;:]+@[^\s@<>"'(),;:]+/g, '[address]');
}
