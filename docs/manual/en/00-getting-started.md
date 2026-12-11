# Getting started

## What the application does

orcAI Desktop is a graphical interface for orcAI 3.0.5, a tool that finds and classifies killer whale acoustic signals in recordings. In the application you can:

- create projects and add audio recordings;
- run predictions on recordings with ready-made models;
- review the results on a spectrogram and export them;
- train and fine-tune your own models.

The application runs the same orcAI engine as the command line. A project created in the application opens in a terminal, and the other way around, without any conversion. The exact command of any run is on the **Command** tab in the **Jobs** console.

The application version is **1.0.5**. The same number is shown in **Help & About → About**. The build is for macOS (Apple silicon).

## Conventions

| Formatting | Meaning |
|------------|---------|
| **Bold** | Sections, tabs, buttons, and fields |
| `Monospace` | File and folder names, orcAI commands and flags, class codes |
| "Quotation marks" | Chapter titles, values you pick from a list, and messages of the application |

A warning without which a step fails or data is lost is a separate paragraph. It starts with **Important.**

## Sections of the application

| Section | Purpose |
|---------|---------|
| **Home** | Starting and stopping Sidecar and the orcAI engine |
| **Projects** | Creating projects, recordings, annotations, parameters |
| **Predictions** | Running predictions, reviewing signals on a spectrogram, filtering |
| **Training Pipeline** | The training wizard and the pipeline steps |
| **Models** | Models, their tests, and the choice of a model for predictions |
| **Results** | The summary of the project |
| **Jobs** | The history of runs and the console |
| **Settings** | Interface language and runtime |
| **Help & About** | The user guide, the version, and the license |

Until a project is selected, **Predictions**, **Training Pipeline**, **Models**, **Results**, and **Jobs** are unavailable. See the "Projects" chapter.

## First launch {#first-launch}

When the application opens, Sidecar (the API service of the application) and the orcAI engine are stopped, and progress is at zero.

1. On the **Home** page, click **Start**. Sidecar and the orcAI engine start.
2. Wait for the green lamp: "Sidecar (API) and orcAI engine are running." The first start can take about a minute.
3. Open **Projects** and create a project, or connect a folder that is already a project.

To start the runtime together with the application, turn on **Start engine on launch** in **Settings → Runtime**. The switch is off by default.

The built-in models `orcai-isl-v1` and `orcai-nor-v1` are already part of the application. You do not need to download them.

Computation uses the CPU by default. To use the GPU, choose it in **Settings → Runtime**. The application sets no minimum amount of memory. Training time and disk use depend on your recordings: the wizard shows an estimate (see the "Training" chapter).

## Main workflows

### Predictions on recordings

1. In **Projects**, create a project with the goal "Predictions" or "Full cycle" and add WAV files (see "Project goal" in the "Projects" chapter).
2. In **Predictions**, on the **Parameters** tab, choose a model and files, then click **Start predictions**.
3. On the **Analysis** tab, review the signals on the spectrogram.
4. To remove signals that are too short or too long, open the **Filtering** tab.

The summary of the project is in **Results**. The history of runs is in **Jobs**.

### Training your own model

1. In **Projects**, create a project with the goal "Model training" or "Full cycle". Add WAV files and `.txt` annotation files. The annotation name must match the recording name.
2. In **Training Pipeline**, open the wizard and go through its steps.
3. In **Models**, check the test and click **Use** to take the model for predictions.

**Important.** Steps that need annotations do not start until at least one recording has a paired `.txt`. See the "Training" chapter.

## Interface language

The language of the interface and the help is set in **Settings → Interface**. English is the default. Class codes (`WHISTLE`, `BUZZ`, and others), file names, and orcAI commands are not translated.

## Help & About {#help-section}

The **Help & About** item in the sidebar has three tabs:

- **User guide**: this text;
- **About**: the version and the authors;
- **License**: the terms of CC BY-SA 4.0.

In the top-right corner of the main sections, the **Help & About** control (a ? mark) opens the chapter for the current screen. The **Help & About** page itself does not have this control.

The application is distributed under the CC BY-SA 4.0 license. Third-party components are listed in the `THIRD_PARTY_LICENSES` file inside the application package.

## If something goes wrong

| Message | What to do |
|---------|-----------|
| Start components first | Open **Home**, click **Start**, and wait until Sidecar and the orcAI engine are ready |
| Requires the orcAI engine (Home → "Start") | Start the engine on **Home** |
