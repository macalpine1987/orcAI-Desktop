# Projects

A project is a folder on disk that holds everything for one study: recordings, annotations, prediction results, intermediate training files, and trained models. The application uses the same folder structure as orcAI on the command line. You can open a ready folder created in a terminal in the application without any conversion.

To create and manage projects, the Sidecar and the orcAI engine must be running on the **Home** page. Otherwise the application says: "Project creation and management (initialization, WAV import, recording_table.csv) require Sidecar and a ready orcAI engine."

Until a project is selected, the **Predictions**, **Training Pipeline**, **Models**, **Results**, and **Jobs** menu items are unavailable. **Home**, **Projects**, **Settings**, and **Help & About** are always available.

## What is in a project folder

After initialization (the `orcai init` command), orcAI creates parameter files named after the project:

- `<name>_orcai_parameter.json`: parameters of the model, the spectrogram, and the classes;
- `<name>_call_duration_limits.json`: signal duration limits for filtering;
- `<name>_hps_parameter.json`: parameters of the hyperparameter search.

Everything else appears as you work:

| Folder or file | Contents |
|----------------|----------|
| `recordings/` | The project's WAV files |
| `annotations/` | `.txt` annotation files |
| `recording_table.csv` | The recording table: orcAI uses it to decide which files to process |
| `spectrograms/` | Spectrograms for training |
| `label_arrays/` | Label arrays built from annotations |
| `tvt_data/` | Training, validation, and test datasets |
| `models/` | Trained models |

The **Artifacts** tab shows the number of files, the size, and the last change time of these folders.

## Creating a project

1. Click **Create project**.
2. In step 1, "Work goal", choose the project goal (see "Project goal"), enter a name, and choose a folder with **Choose…**. The "Folder" field shows the final path of the project folder: the application builds the folder name from the project name.
3. Click **Next**. The button is unavailable until the name and folder are filled in or while the Sidecar is not running.
4. In step 2, "Initialize project", the application creates the folder and the parameter files. If the orcAI engine is not ready yet, the application says "Waiting for the orcAI engine — init starts automatically once it is running" and continues on its own. When it finishes, you see "Project created."

You cannot change the project name after creation: it matches the project folder. If you need a different name, create a new project.

If the application says the name is taken, choose another one. If it says the folder already exists on disk and looks like an orcAI project, do not create a project with that name. Connect the folder with **Open project folder** (see below).

## Opening projects

The **Projects** section has three actions that are easy to confuse:

1. **Project list**: shows the projects the application knows about. A click on a project opens it and makes it active.
2. **Open project folder** in the top row while a project is open: shows the project folder in the file manager. The button does not connect another folder.
3. **Open project folder** in the "No project selected" state: connects an existing orcAI folder from disk, including one created in a terminal. No re-initialization is needed.

**Important.** Actions 2 and 3 have the same label but different meanings. To connect an existing folder, use action 3, not creation of a project with the same name.

**Change project** sits in the top row between **Open project folder** and **Project list**. The button opens the folder picker and makes the chosen folder the current project.

The active project is shown in the header on every screen. Opening a project makes it active, and no separate button is needed.

If a project is created but not initialized, the project card shows the "not initialized" badge and the **Initialize project** button. Until it is initialized, other sections show the hint "Initialize the project first."

## Project goal {#focus}

The goal determines which tabs and buttons the **Projects** section shows and whether the **Training Pipeline** section is open. The goal does not block data: changing it deletes nothing.

| Goal | Project tabs | Buttons | "Training Pipeline" section |
|------|--------------|---------|-----------------------------|
| Predictions | **Recordings**, **Parameters** | **Predict** | The menu item is visible but unavailable |
| Model training | **Recordings**, **Annotations**, **Artifacts**, **Parameters** | **Training wizard** | Available |
| Full cycle | All four | **Predict**, **Training wizard** | Available |

You choose the goal when you create the project. Later you can change it with the switches in the header of the project card. After saving, the application says "Project goal saved."

A project created in a terminal has no goal set. The application infers it from the folder contents and marks it "goal from artifacts". You can choose a goal yourself.

## Project tabs

### Recordings

The list of the project's WAV files. To add files, click **Add WAV** or drag files (or folders of them) into the "Drop WAV files or a folder of them here" area. Only WAV files are accepted. If a file has a name that is already in the project, the application skips it: "a file with this name is already in the project".

Recording names without the extension must be unique. orcAI uses the name to find the matching annotation and to name result files.

The table has these columns:

| Column | What it shows |
|--------|---------------|
| Select | A checkbox: checked rows are pre-selected in the **Predictions** section. If none are checked, every WAV opens, with new and failed ones checked |
| File | The recording name |
| Ch. | The channel of the recording. For multichannel files you can change it in the table. The value is saved to `recording_table.csv` |
| Rate, Length, Size | Sampling rate, duration, file size |
| Annotation | ".txt present" or "none" |
| Predictions | The state: "Done", "Running", "Error", "Not run" |

Project files are stored at their original sampling rate. During predictions orcAI converts the audio to the rate set in the model parameters (48,000 Hz, 48 kHz, for the built-in models).

Above the table there are two switches:

- "CSV columns" shows all columns of `recording_table.csv`, and "Compact" returns the short view;
- "Update CSV columns automatically" (on by default): after you add or remove WAV files and annotations, the application runs `create-recording-table` itself. When the switch is off, update the table with **Refresh table**.

Table rows can carry marks: "not in table" (the WAV is in the folder but not in the table), "WAV missing" (the row exists, the file does not), "duplicate" (a repeated name).

**Delete WAV** deletes the selected recordings from disk. Before deleting, the application asks for confirmation: "WAV files will be deleted from disk and the recording table refreshed." You cannot restore deleted files.

**Predict** opens the **Predictions** section with every WAV of the project. The button is unavailable if the project has no WAV files, is not initialized, has no rows in the recording table, or the table is out of date. In the last case the application asks you to press **Refresh table** first.

### Annotations

This tab is for training and is not needed for predictions. An annotation is a file in which you marked by hand where and which sound is heard. The format is Audacity label text (`.txt`: start, end, class name). For how to annotate, see the "Training" chapter.

Add annotations with **Add annotations**, or drag `.txt` files or folders of them in. The application copies the files into the `annotations/` folder.

The annotation file name must match the WAV name without the extension: `clip.wav` matches `clip.txt`. A file with no matching WAV stays in the same table with a No WAV tag; its class cells are dashes. The summary still counts these files: "without WAV pair: N". Right after import the header says the `.txt` name does not match a recording and gives an example: clip.wav ↔ clip.txt. The message can be closed. Delete uses **Delete annotations**.

Do not add prediction result files (`*_predicted.txt`, `*_filtered.txt`): they are not annotations. The application rejects them and explains: "Copy the file and rename so it matches the WAV: clip.wav → clip.txt (no _predicted / _filtered suffix). Then add again."

The application writes the classes of new annotations into the `calls` list of the project parameters: "Annotation classes written into calls". Labels that are not in `calls` are listed separately ("Labels outside parameter calls"). This is a hint about a mismatch between the files and the parameters.

The note on this tab refers to the recording table (see "Recording table and classes").

**Open annotations folder** shows the `annotations/` folder in the file manager. **Delete annotations** deletes the selected `.txt` files: select them in the table first.

The **Training wizard** button on this tab is unavailable until at least one WAV has a matching `.txt`. It leads to the **Training Pipeline** section.

### Artifacts

A table of the folders that orcAI commands create: folder name, number of files, size, last change time. **Open** shows the folder in the file manager. The tab only shows contents. You cannot delete files here: to free space, delete them in the file manager. Before that, make sure the folder is not needed for the next steps (see the "Training" chapter).

### Parameters

An editor for the `<name>_orcai_parameter.json` file. The training wizard, the pipeline steps, and predictions use these parameters. The main keys are `calls` (classes), `spectrogram` (spectrogram parameters), `snippets` (cutting into snippets), `model` and `architecture` (the neural network design), and `seed` (the starting value of the random number generator). The "Training" chapter explains what each parameter means.

A label shows the state of the file: "Valid", "Modified", "Error". The application checks the text as you type. **Save** is available only for modified, valid text. **Revert** restores the saved version. **Export** saves the parameter file to the path you choose. If the parameter file does not exist yet, the tab says "Parameter file not created yet — initialize the project."

A warning icon next to the label ("Classes excluded from calls — click to view") opens the "Excluded from calls" list.

After you change the `calls` list, the recording table needs a column for the new class. With automatic updating on, the application adds it for you. If automatic updating is off, click **Refresh table**.

## Data readiness {#readiness}

The "Data readiness" panel above the tabs checks the contents of the project folder and shows five cards with a lamp:

| Card | What is checked |
|------|-----------------|
| Recordings | The number of WAV files and whether the table is current: "table current", "table out of date", "no table" |
| Annotations | How many WAV files have a matching `.txt`: "N of M annotated" |
| Predictions | How many recordings have been predicted: "N of M done" |
| Datasets | Whether `tvt_data` is ready: "tvt_data ready" or "tvt_data empty" |
| Model | Whether a trained model is in `models/` and how many checkpoints it has |

Cards that the selected goal does not need are inactive and marked "not required". A green lamp means the step is done. A highlighted card shows the step to take next.

Next to the tabs there is a "Show steps" button (a list icon). It opens the "Next steps" block with a list of actions, for example "Add annotations for N recordings", "Predict the remaining N recordings", "Refresh the table for N WAV". Under each step the orcAI command is shown. A click on a step opens the right section. When the project is ready for a full cycle, the panel says: "Project is ready for a full cycle: run predictions with a model from this folder."

The suggestions of the panel are advisory. The exception is operations that need annotations: the training wizard and the pipeline steps do not start until at least one WAV has a matching `.txt` (see the "Training" chapter). The **Training wizard** and **Predict** buttons do not work while the recording table has no rows.

After you add recordings, the application does not switch tabs for you: the next step is highlighted.

## Recording table and classes

`recording_table.csv` links recordings to annotations. For each recording it has the path to the WAV, the path to the annotation (if there is one), the channel, and one column for each class in `calls` (`WHISTLE`, `BUZZ`, and others).

The value in a class column says that the annotator labeled this class in the recording completely:

- `True` ("present"): the class is labeled. Training treats the stretches where the annotation has no such class as the absence of the class;
- `False` ("masked"): the class was not labeled in this recording. Training ignores this recording for this class, both in the loss function and in the metrics.

A mask is needed when not all classes were labeled in a recording. If you do not mask an unlabeled class, the model learns that the sound is absent, although it may have been there.

orcAI on the command line (`orcai create-recording-table`) leaves the class columns empty. After the application creates or updates the table, it sets `True` in all class columns of every recording that has an annotation. It keeps explicit `False` and `0`. A recording without an annotation keeps empty cells. If a recording has no `True` for any class, the `create-label-arrays` step skips it.

On the **Annotations** tab the line under the buttons is only the summary "Labeled: N of N · without WAV pair: N". A dash in a class cell means the table has no value. Hovering the dash shows: "No value. Refresh table sets True when the recording has an annotation."

**Important.** The application assumes that all classes in `calls` are labeled in a recording that has an annotation. If you labeled only some classes, set `False` for the rest: edit `recording_table.csv` in a spreadsheet editor and save it as CSV. A normal table update keeps your edits, and **Rebuild from scratch** resets them. Without the edit, the model learns to treat unlabeled classes as absent.

An out-of-date table also gets in the way. The signs are "WAV files outside the table — press "Refresh table"" or "recording_table.csv not created yet". While the table is out of date, **Predict** is unavailable.

### Refreshing the table

**Refresh table** opens the "Refresh recording table" window.

- If there is no table yet, the window says: "There is no table yet — it will be built from the WAVs in recordings/".
- If a table exists, the window says: "Existing rows stay, new recordings are added, and paths are updated (-ut -up)". **Refresh** does this.
- **Rebuild from scratch** deletes the current CSV and builds it again. Channels and classes that you edited by hand are reset.

The **Advanced** block opens these parameters:

| Parameter | orcAI flag | Purpose |
|-----------|------------|---------|
| Default channel | `-dc` | The channel for recordings that have none set. 1 by default |
| Remove duplicate filenames | `-rdf` | Leaves out files with a repeated name |
| Leave files out | `-ep` | Name fragments separated by commas. A file stays out of the table when its path contains one of the fragments. You can choose a JSON file with a list of names |

The refresh runs with `-ut` (the path to the previous table whose rows are kept) and `-up` (update file paths). The automatic update after adding or removing files runs with `-dc 1` and without `-rdf` and `-ep`.

## Deleting a project

**Delete project** (in the header of the project card) offers two actions. In both cases the project disappears from the application list.

- **Remove from list**: the folder on disk and all files stay unchanged. You can connect the folder again later.
- **Delete folder from disk**: the folder is deleted with all WAV files, the recording table, and other data. This cannot be undone.

## If something goes wrong

| Message | What to do |
|---------|-----------|
| Start components first | Open **Home**, click **Start**, and wait until the Sidecar and the orcAI engine are ready |
| Start the Sidecar and orcAI engine on Home to read the project folder | The same |
| A project named «…» already exists. Choose a different name | Enter another name |
| Folder «…» already exists on disk (looks like an orcAI project). Use "Open project folder" | Connect the folder with action 3 (see "Opening projects") |
| Only WAV audio files can be uploaded | Remove files of other formats from the selection |
| Only .txt annotation files can be added | Choose `.txt` files or a folder of them |
| Nothing to add: need .txt files whose names match the WAV | Rename the files by the rule `clip.wav` → `clip.txt` |
| Nothing was imported. Check that the .txt name matches the WAV without extension | Compare the names and check that the application can read the folder |
| a file with this name is already in the project | Rename the new file or keep the existing one |
| No files were removed. Try again or rebuild the recording table | Click **Refresh table**; if that does not help, choose **Rebuild from scratch** |
| Failed to update the recording table | Check that the engine is running and repeat **Refresh table** |
| Add at least one row to the project recording table first | Add WAV files and refresh the table |
| Requires the orcAI engine (Home → "Start") | Start the engine on **Home** |
| Parameter file not created yet — initialize the project | Click **Initialize project** |
