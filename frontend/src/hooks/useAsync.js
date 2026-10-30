import { useCallback, useEffect, useRef, useState } from 'react';

// Runs an async function (usually an API call) when the component appears, and again
// whenever `deps` change or reload() is called.
//   const { data, loading, error, reload } = useAsync(() => listResource('classrooms'), []);
export function useAsync(asyncFn, deps = []) {
  const [state, setState] = useState({ data: null, error: null, loading: true });
  const [tick, setTick] = useState(0);
  const fnRef = useRef(asyncFn);
  fnRef.current = asyncFn; // always call the newest function

  useEffect(() => {
    let active = true; // ignore the answer if the component left or deps changed meanwhile
    setState((prev) => ({ ...prev, loading: true, error: null }));
    fnRef
      .current()
      .then((data) => active && setState({ data, error: null, loading: false }))
      .catch((error) => active && setState({ data: null, error, loading: false }));
    return () => {
      active = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [...deps, tick]);

  const reload = useCallback(() => setTick((t) => t + 1), []);
  return { ...state, reload };
}
