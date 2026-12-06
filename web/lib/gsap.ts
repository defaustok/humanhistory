"use client";

import gsap from "gsap";
import { useGSAP } from "@gsap/react";
import { Draggable } from "gsap/Draggable";
import { InertiaPlugin } from "gsap/InertiaPlugin";
import { SplitText } from "gsap/SplitText";

// Register once, on the client only.
if (typeof window !== "undefined") {
  gsap.registerPlugin(useGSAP, Draggable, InertiaPlugin, SplitText);
}

export { gsap, useGSAP, Draggable, InertiaPlugin, SplitText };
