export function message(error: unknown): string {
  return error instanceof Error
    ? error.message
    : 'Não foi possível concluir. Tente novamente.';
}
