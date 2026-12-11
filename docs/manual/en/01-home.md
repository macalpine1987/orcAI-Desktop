# Home

The **Home** page is the first screen. Here you start the runtime, check the current project, and open the main actions.

Until the runtime is running, only **Home**, **Settings**, and **Help & About** are available. The screen says: "Start Sidecar and the orcAI engine in Home. Until then, only Home, Settings, and Help are available."

## Runtime {#runtime}

Predictions and training need two components. Both are stopped when the application opens, and the progress indicator is at zero.

- **Sidecar (API)**: a local process through which the interface sends commands. It does not connect to the internet.
- **orcAI engine**: the process in which orcAI computes on the CPU or the GPU.

| Button | Action |
|--------|--------|
| **Start** | Starts both components |
| **Restart** | Stops both components and starts them again. Use it when the runtime stops responding |
| **Stop** | Stops the computation and removes unfinished jobs. Finished jobs stay. The window stays open |

When both components are running, the lamp in the corner of the block is green and the caption is: "Sidecar (API) and orcAI engine are running." While they start: "Starting Sidecar (API) and orcAI engine…" The first start can take about a minute: "Loading orcAI and TensorFlow (first launch may take a minute)…" If the wait runs out: "The operation timed out. Try again or restart the runtime."

**Important.** The close button of the window and ⌘W only hide the window: the computation continues. To quit the application, press ⌘Q. This stops the engine and Sidecar.

Choose the device (CPU or GPU) in **Settings → Runtime**. After you change it, the runtime restarts by itself. While CPU is selected, the application does not show Metal or GPU as the current device.

When the runtime is ready, the same block lists the models: the built-in `orcai-isl-v1` and `orcai-nor-v1`, and the trained models of the open project. The caption says: "Shipped inside the app — no download required. Start the orcAI engine to run predictions."

## Current project

The "Current project" card shows four figures: **Recordings**, **Annotations**, **Predicted**, and **Model**. Next to them is the state of the recording table:

- "recording table is up to date";
- "recording table is out of date";
- "recording table missing". The hint says: "No recording_table.csv — create the table after adding WAV files."

Below the figures is the data readiness of the project: recordings, annotations, predictions, datasets, and the model (see "Data readiness" in the "Projects" chapter). Until Sidecar is running, the card says: "Select a project and start Sidecar to see data readiness."

**Open project folder** shows the project folder in Finder when a project is selected. **Change project** opens the folder picker and makes the chosen folder the current project. With no project selected, the card shows **Open project**.

If no project is selected, the card says: "No project selected. Open or create one in Projects."

If the active wizard plan still has steps, the card shows a strip "Wizard · running" or "Wizard · stopped" and the **Pipeline →** link.

## Quick actions and recent jobs

Four cards open actions on the current project:

- **Run predictions**;
- **Train model**;
- **Filter predictions**;
- **View results**.

Without a project the cards cannot be pressed. The hint says: "Create a project or select an active one first."

With a project, each card has its own conditions. If a condition is not met, the card is unavailable and shows a hint:

| Card | Conditions | Hint |
|------|------------|------|
| **Run predictions**, **Filter predictions** | The project goal is "Predictions" or "Full cycle"; the project is initialized; the recording table has at least one row | "Predictions are available when the project goal is Predictions or Full cycle"; "Initialize the project first."; "Add at least one row to the project recording table first." |
| **Train model** | The project goal is "Model training" or "Full cycle"; the recording table has at least one row | "Training is available when the project goal is Model training or Full cycle" |
| **View results** | The project has predictions, annotations, or filtered results | "This project has no predictions, annotations, or filtered results yet." |

You can change the project goal on the project card (see "Project goal" in the "Projects" chapter).

Below the cards is the "Recent jobs" list. The full list is in **Jobs**. Until Sidecar is running, the list says: "Start Sidecar to see the job queue."

## Tips in the header

Tips in the header are off by default. To turn them on, use **Settings → Interface → Show tips**. The setting says: "Tips in the app header: missing WAV files or annotations, an outdated recording table, or too few snippets for training (n_batch × batch_size). Does not block actions."

## If something goes wrong

| Message | What to do |
|---------|-----------|
| The operation timed out. Try again or restart the runtime. | Click **Start** again. If that does not help, click **Restart** |
| Start Sidecar to see the job queue. | Click **Start** and wait until Sidecar and the orcAI engine are ready |
| Select a project and start Sidecar to see data readiness. | Click **Start** and select a project in **Projects** |
| Create a project or select an active one first. | Open **Projects** and create a project or open an existing one |
| Predictions are available when the project goal is Predictions or Full cycle | Change the project goal on the project card in **Projects** |
| Training is available when the project goal is Model training or Full cycle | The same |
| Initialize the project first. | In **Projects**, click **Initialize project** |
| Add at least one row to the project recording table first. | In **Projects**, add WAV files and refresh the recording table |
| This project has no predictions, annotations, or filtered results yet. | Run predictions or add annotations |
