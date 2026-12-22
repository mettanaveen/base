/** Waits at most this many seconds. A line that hangs must not leave a sheet waiting for ever. */
export const within = <T>(w: PromiseLike<T>, seconds: number, say = "There was no answer in time. Check the internet connection and try again."): Promise<T> => {
  let late = 0; const end = new Promise<never>((_, no) => { late = window.setTimeout(() => no(new Error(say)), seconds * 1000); });
  return Promise.race([Promise.resolve(w), end]).finally(() => window.clearTimeout(late));
};
