// Placeholder route for the tab bar's "+" slot. The tab bar always intercepts
// the press (see _layout.tsx) and opens the /quick-add modal instead of
// navigating here — this file exists only because expo-router's file-based
// Tabs needs a real route per Tabs.Screen. If it's ever reached directly
// (e.g. deep link), just bounce to the modal.
import { useEffect } from 'react';
import { router } from 'expo-router';

export default function QuickTabPlaceholder() {
  useEffect(() => {
    router.replace('/quick-add');
  }, []);
  return null;
}
