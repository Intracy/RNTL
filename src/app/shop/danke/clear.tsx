"use client";
import { useEffect } from "react";
export function ClearCart() { useEffect(() => { try { sessionStorage.removeItem("standby-korb"); } catch { /* egal */ } }, []); return null; }
