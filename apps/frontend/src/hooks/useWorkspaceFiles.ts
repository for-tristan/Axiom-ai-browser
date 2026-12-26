import { useCallback, useEffect, useState } from "react";
import {
  addWorkspaceFile,
  deleteWorkspaceFile,
  getWorkspaceFileRecord,
  listWorkspaceFiles,
  type WorkspaceFileMeta,
  type WorkspaceFileRecord,
} from "../utils/workspaceFilesStorage";

export function useWorkspaceFiles(workspaceId: string) {
  const [files, setFiles] = useState<WorkspaceFileMeta[]>([]);
  const [loadedWorkspaceId, setLoadedWorkspaceId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    void listWorkspaceFiles(workspaceId).then((loaded) => {
      if (cancelled) return;
      setFiles(loaded);
      setError(null);
      setLoadedWorkspaceId(workspaceId);
    });
    return () => {
      cancelled = true;
    };
  }, [workspaceId]);

  const loading = loadedWorkspaceId !== workspaceId;

  const addFiles = useCallback(
    async (fileList: FileList | File[]) => {
      const items = Array.from(fileList);
      if (items.length === 0) return;
      setError(null);
      const added: WorkspaceFileMeta[] = [];
      const errors: string[] = [];

      for (const file of items) {
        try {
          const meta = await addWorkspaceFile(workspaceId, file);
          added.push(meta);
        } catch (err) {
          errors.push(err instanceof Error ? err.message : `Failed to save "${file.name}".`);
        }
      }

      if (added.length > 0) {
        setFiles((prev) => [...added.reverse(), ...prev]);
      }
      if (errors.length > 0) {
        setError(errors.join(" "));
      }
    },
    [workspaceId],
  );

  const removeFile = useCallback(async (id: string) => {
    setError(null);
    try {
      await deleteWorkspaceFile(id);
      setFiles((prev) => prev.filter((f) => f.id !== id));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to remove file.");
    }
  }, []);

  const getFileRecord = useCallback(async (id: string): Promise<WorkspaceFileRecord | null> => {
    return getWorkspaceFileRecord(id);
  }, []);

  const clearError = useCallback(() => setError(null), []);

  return {
    files,
    loading,
    error,
    clearError,
    addFiles,
    removeFile,
    getFileRecord,
  };
}
