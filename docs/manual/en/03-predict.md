# Predictions

In **Predictions** a trained model looks for sounds of given classes in your recordings. The result for each recording is saved to a text file next to it. The built-in models `orcai-isl-v1` and `orcai-nor-v1` tell seven classes apart: `BR`, `BUZZ`, `HERDING`, `PHS`, `SS`, `TAILSLAP`, `WHISTLE`. A model you trained yourself looks for the classes chosen during training.

The section has three tabs:

- **Parameters**: choose files and run;
- **Analysis**: view the detected signals on the spectrogram and in a table;
- **Filter**: remove signals of unsuitable duration.

The section is available when the project goal is "Predictions" or "Full cycle". Before you run, the runtime must be running on the **Home** page.

## How predictions work

Knowing how the method works helps you understand what the threshold and the probability mean.

1. orcAI turns the recording into a spectrogram with the parameters the model was trained on.
2. The spectrogram is cut into overlapping pieces about 4 s long. Each piece is shifted by half its length from the previous one.
3. The model scores each piece and, for each class, outputs a probability from 0 to 1 at each moment in time. Classes are scored independently, so several classes can be found at the same moment.
4. Where pieces overlap, the probabilities are averaged.
5. Where the probability of a class is above the threshold, that moment counts as a sound of the class. Consecutive moments are merged into one signal. For each signal, orcAI writes the start, the end, the class and the mean probability.

The precision of boundaries is limited by the model's step. For the built-in models one step is about 0.085 s. Signal boundaries in the label file are rounded to this step.

The model outputs a probability, not a firm decision. A high probability means the sound resembles the training examples. It does not prove the sound is there. Check results by ear and on the spectrogram, especially for recordings made under conditions different from the training ones.

## Parameters {#parameters}

The tab has two blocks: "Run parameters" and "Run queue". Settings are saved automatically.

### Run parameters

| Parameter | Default | Description |
|-----------|---------|-------------|
| Model | `orcai-isl-v1` | The model that will look for signals. Built-in models are marked "built-in". The class list is shown for the model. `orcai-isl-v1` is a good choice for a first run |
| Channel | 1 | Number of the audio channel in a multichannel recording. Numbering starts at 1. For a single recording the value in the field is used. For a recording table the channel is taken from the table row. For mono use 1. The app resets a value below 1 to 1 |
| Threshold | 0.50 | The minimum probability at which a moment in time counts as a sound of the class. The comparison is strict: the probability must be above the threshold |
| Save probabilities | off | Also saves probabilities over time to a separate file. Not needed for labels or the spectrogram |
| Overwrite results | off | When off, finished files are skipped. When on, orcAI replaces existing label files |
| Duration limits during predictions | off | Drops signals that are too short or too long right during predictions. See below |
| Advanced | | Label output path, label suffix, log verbosity |

**Threshold.** The app names the zones of the scale: below 0.5 "Sensitive" (more labels, more false positives), 0.5 "Balanced" (the usual starting point), above it "Strict" (fewer labels, quiet calls may be missed).

Recommendation. Start with 0.50. If the spectrogram shows many extra labels, raise the threshold. If weak signals are missing, lower it. After you change the threshold, run predictions again with overwriting on.

**Important.** The threshold affects the boundaries of signals, not only their number. The lower the threshold, the longer the signals and the more often two neighboring signals merge into one.

**Duration limits during predictions.** Turn the switch on and pick a JSON file ("Select JSON"). For each class it gives the minimum and maximum signal duration in seconds: `[min, max]`. Signals outside the limits do not reach the label file. Recommendation: leave the switch off and filter signals later on the **Filter** tab. You then keep both the full file and the filtered one and can compare them.

**Default values.** The button under "Select JSON" restores the launch parameters to the values from the first start of the app: model `orcai-isl-v1`, channel 1, threshold 0.50, suffix `*`, output path `default`, log verbosity 2. Saving probabilities, overwrite, and duration limits turn off. Saved presets stay in the list.

### Advanced

**Advanced** opens the "Advanced parameters" window.

| Parameter | Description |
|-----------|-------------|
| Label output path | `default`: each recording gets its own label file next to it. A custom path to a `.txt`: labels of all selected recordings go to one file. Labels of different recordings then overwrite each other, so use `default` |
| Label suffix | A string orcAI appends to the class name in the label file. `*` by default: `WHISTLE*` |
| Log verbosity | How many orcAI messages go to the job log: 0 errors only, 1 warnings, 2 info, 3 debug. It does not change the labels. 2 is enough for normal work |

**Label suffix.** If the suffix field is empty, no suffix is added. The file has `WHISTLE`. The **Filter** tab does not run with an empty suffix. The suffix here and on the **Filter** tab must match. The "Type" column on the **Analysis** tab does not show the suffix.

**If you choose a custom output path.** The app warns that labels of several recordings will go into one file and overwrite each other. The same recording with different channels also overwrites the result: orcAI does not put the channel in the file name. Choose `default` or separate paths.

### Run queue

The queue lists all WAV files of the project. Only checked files are processed. The queue is set up in **Projects**: files selected there are already checked here.

| Element | Purpose |
|---------|---------|
| Header | The number of WAV files in the queue, for example "13 files" |
| Filters "All", "New only", "Errors" | Hide rows. They do not change the checkmarks |
| Columns "File", "Ch.", "Status", "Select" | Name, channel, state and the run checkmark |
| Statuses | "Not run", "Running", "Done", "Error", "Filtered" |
| Line "Selected … · shown …" | How many files are checked and how many are visible |

If the checked files include ones that already have predictions, the app asks: "{N} of {M} files already have predictions and will be overwritten. Continue?". If there is nothing to run, the app says "No files to run (all are running or missing from the project)".

### Running

Press **Start predictions**. Files are processed one after another, and the button shows progress: "Running predictions… N / M". **Stop after current file** stops processing when the current recording is finished. Results already written stay.

If a label file already exists for a recording, the app may open the "Label file already exists" window. Choose **Overwrite** or **Skip this file**. The same window appears on the **Filter** tab when a `*_predicted_filtered.txt` file already exists.

### Command and processing time

The orcAI command ("orcAI command") is shown at the bottom. It updates with every parameter change, and the Sidecar runs exactly this command. **Copy** copies it. Next to it is a rough time estimate, "ETA ≈ … (±50%)". The time depends on the processor or graphics card and on the model. With no files selected, the hint "Select files and set parameters to preview the command" is shown instead of the command.

### Presets

Parameter combinations are kept in the "Project preset" list. **Save** updates the selected preset. It does not link a shared preset to the open project. **Save as…** creates a new preset for the open project. While there are no presets, the list shows "No presets yet".

### Run results

For each recording the app creates `<recording name>_c<channel>_<model>_predicted.txt`, for example `clip_003_c1_orcai-isl-v1_predicted.txt`. It is tab-separated text without a header. Each line has five fields: start and end in seconds, the class with the suffix, the mean probability and the label source. Results of different models and channels for one recording go to different files.

For Audacity use "Export to Audacity" on the **Analysis** tab: it saves labels in the Audacity format (start, end, class).

## Analysis {#results}

The tab shows the detected signals. It opens after predictions: before that it is unavailable, with the hint "Run predictions on the Parameters tab first", and while predictions run the hint is "Analysis opens after prediction finishes".

The spectrogram is built the way orcAI builds it (`display_kind=orcai`, frequencies 0–16 kHz), so the picture matches the illustrations in publications. A recording longer than 20 minutes is drawn only for the visible stretch.

**Important.** The colored bars on the spectrogram show the time of a signal, like label tracks in Audacity. Vertically a bar is not tied to the frequency of the sound: an orcAI label file has only a start, an end and a class. A bar can therefore lie away from where the trace of the sound is visible on the spectrogram.

### Tab elements

| Element | Purpose |
|---------|---------|
| Playback bar | Playback, mark opacity, zoom. "Previous recording" and "Next recording" switch files |
| Spectrogram | Marks of detected signals as colored bars. Each class has its own color. Palettes: inferno, viridis, plasma, magma, cividis, Greys. Greys is the default when the project has no choice. The tiles stay gray orcAI numbers; the interface paints the color |
| Segment rail | The recording is divided into 200 s segments. The frame shows the visible window, the slider scrolls the file |
| **Classes** button | Hide individual classes and set the probability level for display |
| "Original" / "Filtered" switch | Which label file is shown: `*_predicted.txt` or `*_predicted_filtered.txt` |
| "Model parameters" button | The parameters the predictions ran with. View only |
| "Export to Audacity" button | Saves labels of the checked files in the Audacity format. The current file is checked by default |
| "Results" button | Goes to the project summary table |
| "Detected signals" table | Start, end, duration, class, type, probability. A click on a row moves the spectrogram to the signal |

The table shows the signals of the selected segment or of the whole file: the "Segment" / "Whole file" switch. "Table columns" turns columns on and off. The class is a code, for example `WHISTLE`. The type is a readable name, often taken from the label synonym.

**Probability filter.** On the **Classes** rail the probability level sets which signals are shown: only signals strictly above the chosen level stay. This is display only, and the label file does not change. Zero shows everything. The probability of a signal here is its mean probability. The threshold for writing to the file is set on the **Parameters** tab.

Recommendation. To choose a threshold, run predictions with a low threshold and raise the display level. Then pick a value and run predictions again with it: the signal boundaries at a different threshold will differ a little.

If there are no signals, the tab says why:

- "No label segments for this recording";
- "No segments above the probability threshold — lower it in the toolbar";
- "No signals in the selected segment. Switch to "Whole file"".

The switches affect display only. You can turn the spectrogram off in **Settings**, block "Analysis · display": the tab then shows the "Detected signals" table at full height.

**Important.** Do not confuse the **Analysis** tab with the **Results** section in the sidebar: **Results** holds summary data for all recordings in the project.

## Filter {#filter}

The model can mark signals that are too short or too long. On the **Filter** tab you set an allowed duration for each class, and signals outside the limits are excluded. The orcAI command `filter-predictions` does the filtering. The tab is available when the project has WAV files, the engine is running and at least one file has predictions.

### Workflow

1. Select a class by clicking its row in the table. The histogram shows the distribution of durations of the signals found for that class.
2. Set the minimum and maximum in seconds: type values or drag a region on the histogram. A double-click on the histogram clears both limits.
3. Check the preview: the "Found", "Kept" and "Dropped" columns and the line "{N} of {M} detections will remain".
4. Click **Apply filter**.

The original `*_predicted.txt` file is not changed. The result is written next to it as `*_predicted_filtered.txt`. If that file already exists, turn on "Overwrite existing _filtered.txt". "Apply to all project files" applies the same limits to all files with predictions.

The orcAI command that will run is shown at the bottom. Next to it is the number of files it will run for ("×N files").

### Limits table

Minimum and maximum are set in seconds. An empty minimum counts as 0. An empty maximum ("—") means there is no upper bound (`null` in JSON).

The first row of the table is **default**. Its limits apply to classes without a row of their own. Classes for which the example defines no values are handled by the **default** row. If a row with the class name exists, orcAI applies its limits, even if the minimum is 0 and the maximum is not set. Classes missing from the selected result files do not appear in the table.

The histogram is shown in two cases:

- one class is left without its own row: the histogram shows its signals;
- several classes are left without their own row: no common chart is drawn. Select a class by clicking its row in the table, including `default`.

### Defaults and the example

By default every class has a minimum of 0 and no upper bound, so orcAI removes nothing. The app warns about this: "The default limits set is active… orcAI will not remove any detection until you set your own min/max".

To fill in the limits from the publication, click **Example**. The upper bound stays open. The example is set for the classes of the built-in models, so it is unavailable for the predictions of another model. **Load** and **Save** read and write the file `*_call_duration_limits.json`, and **Reset** restores the default values.

Recommendation. Choose limits using the histogram and listen to the signals that would be dropped before you apply the filter to all files.

### If the filter does not run

- "No label files to filter. Run predictions on the Parameters tab first": run predictions on at least one file.
- "Filtering needs a non-empty label suffix. Set it on the Parameters tab": restore the suffix, for example `*`.
- "Minimum duration cannot be greater than maximum": correct the limits.
