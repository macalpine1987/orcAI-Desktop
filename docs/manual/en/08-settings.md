# Settings

The section has two tabs: **Runtime** and **Interface**. The application version is in **Help & About → About**, not here.

## Runtime

| Setting | What it does | Default |
|---------|--------------|---------|
| **Start engine on launch** | Starts the runtime when the application opens, without **Start** on **Home**. The hint is: “Otherwise start it with the button on Home.” | Off |
| **Show spectrogram** | It sits on this tab, and it changes the **Analysis** tab. Off: “on Analysis the Detected signals table fills the plot area (no playback bar). Class and probability filters stay available from the Classes button on the file strip.” | On |
| **Neural network device** | CPU or GPU. “CPU by default. The device TensorFlow uses for predictions and training. The runtime restarts after a change.” | CPU |

For a recording longer than 20 minutes the spectrogram is drawn for the visible stretch, not for the whole file at once.

### Data

This block is on the same tab.

| Setting | What it does |
|---------|--------------|
| **Projects folder** | The folder the wizard offers when you create a project. An empty path uses the home folder. The buttons are **Browse** and **Open** |
| **Application data**, **Sidecar log** | Internal files. You can open them to see where the application keeps its own data |
| **Spectrogram cache** | Spectrogram tiles in `~/.orcai-desktop/spec-cache`. **Clear** deletes the cache. “Recordings and projects are not touched.” After that: “Spectrogram cache cleared” |
| **Reset application** | The **Reset** button |

**Important.** Reset asks: “Reset the application?” The dialog says: “Job history, the project list, caches, the settings file, and the Sidecar log will be deleted. Recording folders on disk stay. The runtime will stop. This cannot be undone.” Project folders on disk, recordings, and trained models stay. After a reset, open the project again from its folder.

## Interface

| Setting | What it does | Default |
|---------|--------------|---------|
| **Language** | Russian or English. Help follows the interface language. “English by default. Your choice is saved.” | English |
| **Show tips** | Tips in the header. “Tips in the app header: missing WAV files or annotations, an outdated recording table, or too few snippets for training (n_batch × batch_size). Does not block actions.” | Off |
| **Interface scale** | 100% or 125%. The sidebar, the studio, and the console change together | 100% |
| **Full screen** | “When enabled, the app opens full screen on launch.” In a window that is already open, F11 toggles the same mode | Off |
| **Default console** | **Collapsed** or **Expanded**. “Console state on launch and when changed here. The dock toggle saves the same preference.” | Collapsed |

A mini layout sits on the right. The caption is: “Mini “Jobs” layout at the selected scale, theme, and console.”
