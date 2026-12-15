import { useCallback, useEffect, useState } from 'react';

// Loads all expenses once the person is signed in, and exposes helpers so the
// Add, Review and Dashboard screens always agree on the same data.
export function useExpenses(call, enabled) {
  const [items, setItems] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const reload = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const res = await call('list');
      setItems(res.expenses);
    } catch (e) {
      setError(e.message || 'Could not load expenses.');
    } finally {
      setLoading(false);
    }
  }, [call]);

  useEffect(() => {
    if (enabled) reload();
  }, [enabled, reload]);

  const upsert = useCallback((expense) => {
    setItems((list) => {
      if (!list) return [expense];
      const i = list.findIndex((x) => x.id === expense.id);
      if (i < 0) return [...list, expense];
      const copy = list.slice();
      copy[i] = expense;
      return copy;
    });
  }, []);

  const remove = useCallback((id) => {
    setItems((list) => (list ? list.filter((x) => x.id !== id) : list));
  }, []);

  return { items, loading, error, reload, upsert, remove };
}
