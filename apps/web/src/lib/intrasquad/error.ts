/** A request the intrasquad can't carry out, with a message for whoever made it. */
export class IntrasquadError extends Error {
  status: number
  constructor(message: string, status = 400) {
    super(message)
    this.status = status
  }
}
