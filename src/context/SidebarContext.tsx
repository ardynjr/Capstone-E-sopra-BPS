import { createContext, useContext, useState, useEffect, ReactNode } from "react";

interface SidebarContextType {
  collapsed: boolean;
  setCollapsed: (val: boolean) => void;
  toggleCollapsed: () => void;
  forumUnread: number;
  setForumUnread: (count: number) => void;
}

const SidebarContext = createContext<SidebarContextType | undefined>(undefined);

const STORAGE_KEY = "esopra_sidebar_collapsed";

export function SidebarProvider({ children }: { children: ReactNode }) {
  const [collapsed, setCollapsedState] = useState<boolean>(() => {
    try {
      return localStorage.getItem(STORAGE_KEY) === "true";
    } catch {
      return false;
    }
  });
  const [forumUnread, setForumUnread] = useState<number>(0);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, String(collapsed));
    } catch {
      // Abaikan jika storage tidak tersedia
    }
  }, [collapsed]);

  const setCollapsed = (val: boolean) => setCollapsedState(val);
  const toggleCollapsed = () => setCollapsedState((prev) => !prev);

  return (
    <SidebarContext.Provider
      value={{ collapsed, setCollapsed, toggleCollapsed, forumUnread, setForumUnread }}
    >
      {children}
    </SidebarContext.Provider>
  );
}

export function useSidebarLayout(): SidebarContextType {
  const ctx = useContext(SidebarContext);
  if (!ctx) {
    return {
      collapsed: false,
      setCollapsed: () => {},
      toggleCollapsed: () => {},
      forumUnread: 0,
      setForumUnread: () => {},
    };
  }
  return ctx;
}
