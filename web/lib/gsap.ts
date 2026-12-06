"use client";

import gsap from "gsap";
import { useGSAP } from "@gsap/react";
import { Draggable } from "gsap/Draggable";
import { InertiaPlugin } from "gsap/InertiaPlugin";

// Register once, on the client only.
if (typeof window !== "undefined") {
  gsap.registerPlugin(useGSAP, Draggable, InertiaPlugin);
}

export { gsap, useGSAP, Draggable, InertiaPlugin };
