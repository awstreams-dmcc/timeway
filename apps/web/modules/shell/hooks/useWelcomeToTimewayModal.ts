import { parseAsBoolean, useQueryState } from "nuqs";
import { useEffect, useState } from "react";

import { sessionStorage } from "@calcom/lib/webstorage";

const STORAGE_KEY = "showWelcomeToTimewayModal";
const ORG_MODAL_STORAGE_KEY = "showNewOrgModal";

export function useWelcomeToTimewayModal() {
  const [welcomeToTimewayModal, setWelcomeToTimewayModal] = useQueryState(
    "welcomeToTimewayModal",
    parseAsBoolean.withDefault(false)
  );

  const [isOpen, setIsOpen] = useState(false);

  useEffect(() => {
    // Don't show personal modal if org modal flag is set (org modal takes precedence)
    const hasOrgModalFlag = sessionStorage.getItem(ORG_MODAL_STORAGE_KEY) === "true";
    if (hasOrgModalFlag) {
      setIsOpen(false);
      return;
    }

    if (welcomeToTimewayModal) {
      setIsOpen(true);
      return;
    }

    if (sessionStorage.getItem(STORAGE_KEY) === "true") {
      setIsOpen(true);
    }
  }, [welcomeToTimewayModal]);

  const closeModal = () => {
    setIsOpen(false);
    // Remove the query param from URL
    setWelcomeToTimewayModal(null);
    // Also clear sessionStorage
    sessionStorage.removeItem(STORAGE_KEY);
  };

  return {
    isOpen,
    closeModal,
  };
}

export function setShowWelcomeToTimewayModalFlag() {
  sessionStorage.setItem(STORAGE_KEY, "true");
}
