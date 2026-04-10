import { useCallback, useMemo } from "react";
import config from "@/castkit.config";
import { createClient } from "@/sdk/api/client";
import { useAuth } from "@/sdk/hooks/useAuth";

export function useMiniApp() {
  const { token } = useAuth();
  
  const client = useMemo(() => createClient({ token }), [token]);

  const runAction = useCallback(async (action: string, payload?: any) => {
    console.log(`Running action: ${action} for app: ${config.appId} with payload:`, payload);
    return client.postAction(config.appId, action, payload);
  }, [client]);

  return {
    context: {
      appId: config.appId,
      permissions: config.permissions
    },
    runAction
  };
}
