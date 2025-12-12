"use client";

import { useEffect } from "react";

export default function GoaInit() {
  useEffect(() => {
    void import("@abgov/web-components");
  }, []);

  return null;
}
