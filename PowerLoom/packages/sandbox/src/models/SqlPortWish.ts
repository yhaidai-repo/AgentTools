// Which host port a Local SQL container should publish.
export interface SqlPortWish {
  /** A port to publish: it must be free, or the call is refused. */
  hostPort?: number;
  /** The port the vault's Local SQL connection remembers: tried first when no port is named, else the service's range is used. */
  preferredHostPort?: number;
}
