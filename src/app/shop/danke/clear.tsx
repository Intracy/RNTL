"use client";
import { useEffect } from "react";
export function ClearCart() { useEffect(() => { try { sessionStorage.removeItem("rntl-korb"); } catch { /* egal */ } }, []); return null; }
