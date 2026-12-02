import React from "react";
import {createRoot} from "react-dom/client";
import {WorldDesignOverview} from "../components/WorldComposerPanels";
import {BlenderPilotPreview} from "../components/BlenderPilotPreview";
import type {PathwayProject} from "../lib/model";

const target=document.getElementById("root");
if(!target)throw Error("Contenitore assente");
const embedded=document.getElementById("pilot-archive")?.textContent?.trim();
createRoot(target).render(embedded
  ? <BlenderPilotPreview initialArchive={embedded}/>
  : <WorldDesignOverview project={{scenes:[]} as unknown as PathwayProject}/>);
