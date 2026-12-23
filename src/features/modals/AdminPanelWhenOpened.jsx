import { lazy, Suspense, useState } from "react";
import { useAdminAuth } from "../../contexts/AdminAuthContext";
import LoadingBunker from "../../components/LoadingBunker";

const AdminPanel = lazy(() => import("../../components/AdminPanel"));

/**
 * Loads the admin panel the first time a signed-in admin opens it, then keeps
 * it mounted so its view survives closing and reopening, as before.
 */
export default function AdminPanelWhenOpened() {
  const { showAdminPanel, isAuthenticated } = useAdminAuth();
  const [opened, setOpened] = useState(false);
  if (!opened && showAdminPanel && isAuthenticated) setOpened(true);
  if (!opened) return null;
  return (
    <Suspense fallback={<LoadingBunker />}>
      <AdminPanel />
    </Suspense>
  );
}
