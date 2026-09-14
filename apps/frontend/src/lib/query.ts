import { signal, type Signal } from '@preact/signals';
import { useEffect, useRef } from 'preact/hooks';
import {
  QueryClient,
  QueryObserver,
  type QueryObserverResult,
  type DefaultError,
} from '@tanstack/query-core';

export const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 1000 * 60,
      retry: 1,
    },
  },
});

export function useQuery<TData = unknown>(
  opts: () => { queryKey: Array<string | undefined>; queryFn: () => Promise<TData> },
) {
  const ref = useRef<{
    data: Signal<TData | undefined>;
    isLoading: Signal<boolean>;
    error: Signal<Error | null>;
    unsub: (() => void) | null;
  }>();

  if (!ref.current) {
    ref.current = {
      data: signal<TData | undefined>(undefined),
      isLoading: signal(true),
      error: signal<Error | null>(null),
      unsub: null,
    };
  }

  const { data, isLoading, error } = ref.current;

  useEffect(() => {
    const { queryKey, queryFn } = opts();
    const observer = new QueryObserver(queryClient, {
      queryKey: queryKey.filter(Boolean) as string[],
      queryFn,
    });

    const unsubscribe = observer.subscribe((result: QueryObserverResult<TData, DefaultError>) => {
      data.value = result.data;
      isLoading.value = result.isLoading || result.isFetching;
      error.value = result.error as Error | null;
    });

    ref.current!.unsub = unsubscribe;
    return () => {
      unsubscribe();
      ref.current!.unsub = null;
    };
  }, []);

  return { data, isLoading, error };
}

export function useMutation<TData = unknown, TVars = unknown>(opts: {
  mutationFn: (vars: TVars) => Promise<TData>;
  onSuccess?: (data: TData) => void;
  onError?: (error: Error) => void;
  onSettled?: () => void;
}) {
  const ref = useRef<{
    isLoading: Signal<boolean>;
    error: Signal<Error | null>;
  }>();

  if (!ref.current) {
    ref.current = {
      isLoading: signal(false),
      error: signal<Error | null>(null),
    };
  }

  const { isLoading, error } = ref.current;

  const mutate = (vars: TVars) => {
    isLoading.value = true;
    error.value = null;
    opts.mutationFn(vars)
      .then((data) => {
        opts.onSuccess?.(data);
      })
      .catch((err) => {
        error.value = err as Error;
        opts.onError?.(err as Error);
      })
      .finally(() => {
        isLoading.value = false;
        opts.onSettled?.();
      });
  };

  return { mutate, isLoading, error };
}
