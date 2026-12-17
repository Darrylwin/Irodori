/** Raised when a puzzle file or the catalogue is invalid. Never an HTTP error: seeding is a CLI task. */
export class PuzzleContentError extends Error {
  constructor(message: string, options?: ErrorOptions) {
    super(message, options);
    this.name = 'PuzzleContentError';
  }
}
