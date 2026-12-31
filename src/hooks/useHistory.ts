import { useCallback, useRef, useState } from 'react';

interface HistoryState<T> {
  past: T[];
  present: T;
  future: T[];
}

export function useHistory<T>(
  initial: T,
  isEqual: (a: T, b: T) => boolean,
  maxDepth = 50
) {
  const [state, setState] = useState<HistoryState<T>>({
    past: [],
    present: initial,
    future: [],
  });

  // Guarda o snapshot antes do início de um arraste contínuo (slider)
  const batchStartRef = useRef<T | null>(null);

  const setTransient = useCallback((next: T) => {
    setState((prev) => {
      if (batchStartRef.current === null) {
        batchStartRef.current = prev.present;
      }
      return {
        ...prev,
        present: next,
      };
    });
  }, []);

  const commitBatch = useCallback(() => {
    setState((prev) => {
      const start = batchStartRef.current;
      batchStartRef.current = null;
      if (start === null || isEqual(start, prev.present)) {
        return prev;
      }
      const nextPast = [...prev.past, start];
      if (nextPast.length > maxDepth) {
        nextPast.shift();
      }
      return {
        past: nextPast,
        present: prev.present,
        future: [],
      };
    });
  }, [isEqual, maxDepth]);

  const setAndCommit = useCallback(
    (next: T) => {
      batchStartRef.current = null;
      setState((prev) => {
        if (isEqual(prev.present, next)) return prev;
        const nextPast = [...prev.past, prev.present];
        if (nextPast.length > maxDepth) {
          nextPast.shift();
        }
        return {
          past: nextPast,
          present: next,
          future: [],
        };
      });
    },
    [isEqual, maxDepth]
  );

  const resetHistory = useCallback((value: T) => {
    batchStartRef.current = null;
    setState({
      past: [],
      present: value,
      future: [],
    });
  }, []);

  const undo = useCallback(() => {
    batchStartRef.current = null;
    setState((prev) => {
      if (prev.past.length === 0) return prev;
      const previous = prev.past[prev.past.length - 1];
      return {
        past: prev.past.slice(0, -1),
        present: previous,
        future: [prev.present, ...prev.future],
      };
    });
  }, []);

  const redo = useCallback(() => {
    batchStartRef.current = null;
    setState((prev) => {
      if (prev.future.length === 0) return prev;
      const next = prev.future[0];
      return {
        past: [...prev.past, prev.present],
        present: next,
        future: prev.future.slice(1),
      };
    });
  }, []);

  return {
    value: state.present,
    canUndo: state.past.length > 0,
    canRedo: state.future.length > 0,
    setTransient,
    commitBatch,
    setAndCommit,
    resetHistory,
    undo,
    redo,
  };
}
