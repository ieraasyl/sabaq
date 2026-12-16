import { useState } from "react";
import type { Plan } from "@sabaq/shared";
import { restore, initial, persist } from "@/lib/storage";
import type { Library, Named } from "@/lib/storage";
export function usePlans(
  shared: Plan | undefined,
  onSave: () => void,
  onError: (message: string) => void,
) {
  const [future, setFuture] = useState<Array<Library>>([]);
  const [history, remember] = useState<Array<Library>>([]);
  const [library, setLibrary] = useState(restore);
  const { plans, active } = library ?? initial;
  const plan: Named = shared ? { ...shared, name: "Shared schedule" } : plans[active];
  function save(next: Library, record = true) {
    if (!library) {
      return false;
    }
    try {
      persist(next);
      if (record) {
        setFuture([]);
        remember((previous) => [...previous.slice(-29), library]);
      }
      setLibrary(next);
      onSave();
      return true;
    } catch {
      onError("Browser storage unavailable. Changes could not be saved.");
      return false;
    }
  }
  function edit(changes: Partial<Named>) {
    return (
      !shared &&
      save({ plans: plans.map((p, i) => (i === active ? { ...p, ...changes } : p)), active })
    );
  }
  function undo() {
    const previous = history.at(-1);
    if (library && previous && save(previous, false)) {
      setFuture([...future, library]);
      remember(history.slice(0, -1));
    }
  }
  function redo() {
    const next = future.at(-1);
    if (library && next && save(next, false)) {
      remember([...history, library]);
      setFuture(future.slice(0, -1));
    }
  }

  function create(next: Named) {
    return save({ plans: [...plans, next], active: plans.length });
  }
  function remove() {
    save(plans.length === 1 ? initial : { plans: plans.filter((_, i) => i !== active), active: 0 });
  }
  function select(index: number) {
    if (index !== active) {
      save({ plans, active: index });
    }
  }
  return {
    plan,
    plans,
    active,
    available: !!library,
    edit,
    create,
    remove,
    select,
    undo,
    redo,
    canUndo: !!history.length,
    canRedo: !!future.length,
  };
}
export type Plans = ReturnType<typeof usePlans>;
