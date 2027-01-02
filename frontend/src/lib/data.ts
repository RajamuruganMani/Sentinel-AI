import { demoApi } from "./demo";
import { isDemoMode } from "./mode";
import { localApi } from "./api";

export const dataApi = isDemoMode ? demoApi : localApi;
