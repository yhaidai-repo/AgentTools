/** Makes calls take turns, in the order made; one that fails doesn't stop the next. */
export function inTurns(): <T>(call: () => Promise<T>) => Promise<T> {
  let last: Promise<unknown> = Promise.resolve();

  return (call) => {
    const turn = last.then(call);

    last = turn.catch(() => undefined);

    return turn;
  };
}
