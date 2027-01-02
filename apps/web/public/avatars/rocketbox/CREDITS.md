# Credits

The avatars and animations come from the **Microsoft Rocketbox** library (<https://github.com/microsoft/Microsoft-Rocketbox>, archived October 2026), released under the MIT License, Copyright (c) 2020 Microsoft. Its licence is kept unchanged in [LICENSE-ROCKETBOX.md](LICENSE-ROCKETBOX.md).

If you use the avatars in research, the original authors ask you to consider citing their paper:

> Gonzalez-Franco M, et al. (2020). *The Rocketbox Library and the Utility of
> Freely Available Rigged Avatars.* Frontiers in Virtual Reality 1:561558.
> doi:10.3389/frvir.2020.561558

The local outfit base bodies (`Outfit_Female.high.glb`, `Outfit_Male.high.glb`) are texture-stripped derivatives of Rocketbox `Sports_Female_01` and `Sports_Male_01`. The body colour maps and matching head colour/normal/roughness maps in `outfit/` are derived from those same Rocketbox textures (with the original swimwear regions removed from the body map), and the per-style normal/roughness maps are derived from them; all remain under the same MIT licence. The high-detail `.high.glb` LOD files are also from the Rocketbox library.

This project is not affiliated with or endorsed by Microsoft. The conversion pipeline, loader and demo in this repository are MIT licensed separately (see [LICENSE-ROCKETBOX-THREEJS.md](LICENSE-ROCKETBOX-THREEJS.md)).
