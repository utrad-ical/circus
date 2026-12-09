import { QueryClient } from '@tanstack/react-query';

export const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      // `api()` reports each failure, which retries would repeat
      retry: false,
      // Do not reload a page being edited when its tab gets focus
      refetchOnWindowFocus: false
    }
  }
});
