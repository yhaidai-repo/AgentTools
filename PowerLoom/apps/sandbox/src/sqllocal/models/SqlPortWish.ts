// Which host port a new or recreated container should publish.
export interface SqlPortWish {
  /** A port the caller names: it must be free, or the call is refused. */
  hostPort?: number;
  /** The port a Local SQL connection remembers: tried first when no port is named, else the range is used. */
  preferredHostPort?: number;
}
