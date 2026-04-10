import config from "@/castkit.config";

interface ApiOptions {
  token?: string | null;
}

export function createClient(options?: ApiOptions) {
  const baseURL = config.backendUrl;
  
  const request = async (endpoint: string, method: string, body?: any) => {
    const headers: Record<string, string> = {
      "Content-Type": "application/json",
    };

    if (options?.token) {
      headers["Authorization"] = `Bearer ${options.token}`;
    }

    const response = await fetch(`${baseURL}${endpoint}`, {
      method,
      headers,
      body: body ? JSON.stringify(body) : undefined,
    });

    if (!response.ok) {
      throw new Error(`API Error: ${response.statusText}`);
    }

    return response.json();
  };

  return {
    postAction: async (appId: string, action: string, payload: any) => {
      // Calls POST /api/miniapp/:appId/action
      return request(`/api/miniapp/${appId}/action`, "POST", { action, payload });
    },
    // Other backend abstract methods go here
  };
}
