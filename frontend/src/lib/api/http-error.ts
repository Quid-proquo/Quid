/** FE-085: non-2xx API response. `status` drives retry rules and UI states. */
export class HttpError extends Error {
  constructor(readonly status: number, message: string) {
    super(message);
    this.name = "HttpError";
  }
}
