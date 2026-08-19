import { create } from 'zustand';

export type SaveState = 'saved' | 'saving' | 'dirty' | 'error' | 'conflict';

export type ProjectSummary = {
  id: string;
  name: string;
  status: string;
  timeline_version: number;
  updated_at: string;
};

type ProjectStore = {
  projects: ProjectSummary[];
  activeProjectId: string | null;
  saveState: SaveState;
  errorMessage: string | null;
  setProjects: (projects: ProjectSummary[]) => void;
  setActiveProjectId: (id: string | null) => void;
  setSaveState: (state: SaveState, message?: string | null) => void;
};

export const useProjectStore = create<ProjectStore>((set) => ({
  projects: [],
  activeProjectId: null,
  saveState: 'saved',
  errorMessage: null,
  setProjects: (projects) => set({ projects }),
  setActiveProjectId: (activeProjectId) => set({ activeProjectId }),
  setSaveState: (saveState, errorMessage = null) => set({ saveState, errorMessage }),
}));
