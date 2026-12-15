import { useCallback } from 'react';
import { useNavigate } from 'react-router';
import { signOut } from '../auth';

/** «Выйти»: ends the session and goes to the login page (the same for the sidebar, the header and the «Ещё» sheet). */
export function useSignOut(): () => Promise<void> {
  const navigate = useNavigate();
  return useCallback(async () => {
    await signOut();
    navigate('/admin', { replace: true });
  }, [navigate]);
}
