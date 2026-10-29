import type { PropsWithChildren } from 'react';
import { AppUpdateContext, useAppUpdateController } from './useAppUpdate';

export default function AppUpdateProvider({ children }: PropsWithChildren) {
  const update = useAppUpdateController();
  return <AppUpdateContext.Provider value={update}>{children}</AppUpdateContext.Provider>;
}
