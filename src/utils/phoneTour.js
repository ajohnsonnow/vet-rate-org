/**
 * Vet-Rate.org - Copyright (c) 2024-2026 Anthony Johnson
 * SPDX-License-Identifier: AGPL-3.0-or-later
 *
 * How the guided tour and the header agree on what a phone shows. The header
 * hides its desktop navigation below the `md` breakpoint and offers a menu
 * drawer instead; the tour reads the result of that CSS rather than repeating
 * the breakpoint, so the two cannot drift apart.
 */

export const DESKTOP_NAV_ID = "header-desktop-nav";
export const PHONE_MENU_EVENT = "vetrate:phone-menu";

export function isPhoneHeader() {
  const nav = document.getElementById(DESKTOP_NAV_ID);
  return !!nav && getComputedStyle(nav).display === "none";
}

// The header opens or closes its menu drawer on this event. The open drawer is
// in the page before this returns.
export function setPhoneMenuOpen(open) {
  window.dispatchEvent(new CustomEvent(PHONE_MENU_EVENT, { detail: { open } }));
}
