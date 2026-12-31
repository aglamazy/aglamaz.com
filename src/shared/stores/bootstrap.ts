export interface BootstrapState {
  user: unknown | null;
  member: unknown | null;
  siteInfo: unknown | null;
  readOnly: boolean;
}

/** Applies platform-provided bootstrap data; DOM reading belongs to platform adapters. */
export function hydrateFromBootstrap<T extends BootstrapState>(
  set: (state: Partial<T>) => void,
  bootstrap: Partial<BootstrapState>,
): void {
  set({
    user: bootstrap.user ?? null,
    member: bootstrap.member ?? null,
    siteInfo: bootstrap.siteInfo ?? null,
    readOnly: bootstrap.readOnly === true,
  } as Partial<T>);
}
