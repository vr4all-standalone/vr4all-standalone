## Fallout 3 VR and a GTA III build fix

- **[Fallout 3 VR (F3Quest)](https://github.com/Trastorillo/F3Quest)** brings Trastorillo’s work-in-progress engine to the Quest 3 catalog. Select your PC installation or its Data folder. VR4ALL installs the APK, copies the data and checks the four required files on your headset. The creator tested the English GOG edition 1.7.0.3.
- **GTA III (Liberty City VR)** on Windows now checks both FFmpeg and ffprobe before building. If either is missing, VR4ALL downloads and verifies the pair for the build. If you saw an error starting ffprobe, retry **Build and install**. You can keep your existing build folder.

On first launch, open **F3Quest → Choose the Data folder → Download → Fallout3 → Data** and grant access. Once you see **Data ready**, press **Play**. Keep your DLC and update in place to preserve saves. [VR4ALL Quest v0.1.6](https://github.com/vr4all-standalone/vr4all-quest/releases/tag/v0.1.6) can update the APK after the initial desktop install.

Please report any issues with your headset model and the Activity log. Both changes still need testing on physical headsets.
