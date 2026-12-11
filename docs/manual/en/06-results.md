# Results

The **Results** section gathers the signals from all label files in the project into one table. Use it to see the overall picture: how many signals were found, of which classes, and with what probability. From here you also export results to CSV and to Audacity.

The section reads files and changes nothing in them. To view the signals of a single recording on the spectrogram, use the **Analysis** tab of the **Predictions** section. A trained model is evaluated in the **Models** section (see the "Models" chapter): this section does not count correct and false detections.

The section works when the Sidecar and the orcAI engine are running and an active project is selected. Otherwise it says "Start the orcAI engine on Home" or "Select an active project first". If the project has no predicted files, no files after filtering, and no annotations, the section is inactive and takes you back to **Home** when you open it.

## Data sources

The switch at the top of the section chooses which files to show:

| Source | Files the application reads |
|--------|-----------------------------|
| **Predicted** | `*_predicted.txt`: prediction results |
| **Filtered** | `*_predicted_filtered.txt`: results after filtering by duration |
| **Annotations** | `.txt` files directly in the project's `annotations/` folder: your manual labeling |

The application looks for result files in the whole project folder, including subfolders. It looks for annotations only in the `annotations/` folder itself, not in subfolders.

A source with no files is unavailable. The tooltip says what is missing: "No predicted recordings", "No filtered recordings", or "No annotations".

The "Annotations" source lets you compare the number and duration of signals in your labeling with what the model found. The application does not match these data by time. It does not count which signals the model found correctly and which it missed.

## Figures above the table

Five figures are computed over all files of the selected source:

| Figure | What it is |
|--------|------------|
| Detections | The number of signals (rows in label files) |
| Files | The number of recordings with at least one signal |
| Total time | The total duration of all signals, `mm:ss` (`h:mm:ss` when over an hour) |
| Mean prob. | The mean probability over the signals. Each signal counts once, regardless of length |
| Threshold | The `-th` values of the prediction runs in this project |

"Mean prob." comes from the label files: the application does not recompute it. Annotations have no probability, so a dash is shown.

A model probability is not the share of correct answers. A value of 0.9 means the model is very "sure" by its own scale. It does not guarantee that 9 signals in 10 are real. Neural networks often overstate their confidence. Check a model on labeled data that was not used for training (the test in the **Models** section).

The application takes "Threshold" from the history of prediction jobs in the project, not from the files themselves. If there were several runs with different thresholds, the values are shown separated by " / ". Up to three values appear in full, for example `0.30 / 0.50 / 0.70`. When there are more than three, the well shows the first two and how many remain: `0.20 / 0.40 / +3`. Point at the well: the tooltip states how many thresholds there are and lists every one. If the files exist but the project has no jobs (for example, predictions were run in a terminal), a dash is shown. Point at the dash: the tooltip says that no prediction-job threshold was found and that the orcAI default is 0.50. That is not the threshold that created the files. The "Filtered" and "Annotations" sources also show a dash, without this tooltip.

When you change the table filters, the figures are recomputed over the visible rows. Without filters they show the totals over all files.

## Class distribution

Under the figures there is a "Class distribution" chart: the number of signals of each class ("detections per class"). If the source has no signals, it says "No classes — the selected source has no detections".

## Table

Above the table there are four filter elements:

| Element | What it does |
|---------|--------------|
| File | Shows the signals of one recording ("All files" removes the filter) |
| Class | Shows the signals of one class ("All classes" removes the filter) |
| Probability ≥ | Hides signals whose mean probability is below the value. A signal with a probability equal to the value stays |
| Search | Searches by file name, class, or type. Unavailable while a specific file is selected in the filter |

For the "Predicted" source, the "Probability ≥" field is pre-filled with the lowest threshold among the project's prediction jobs. If there are no jobs, the field stays empty. For the other sources it is empty. The filter does not hide annotation signals: manual labeling has no probability.

**Important.** The "Probability ≥" filter here and the probability filter on the **Analysis** tab differ at the boundary: here the value itself is included in the visible rows, while there only signals strictly above the level are shown. The filters are not linked and do not change files.

The counter on the right shows "showing N of M". The table columns are:

| Column | What it shows |
|--------|---------------|
| File | The recording name |
| Start, End | The time of the signal in the recording |
| Dur. | The duration of the signal |
| Class | The class code, for example `WHISTLE` |
| Type | A readable name of the signal type. For built-in classes these are the names from the publication: whistles, buzzing, prey handling sounds, pulsed calls, breathing, herding calls, tail slaps |
| Probability | A bar: the longer it is, the higher the probability. The number is in the tooltip. For annotations the bar is empty |
| Source | The file kind: predicted, filtered, or annotation |

A click on a column header sorts the table. A second click reverses the order.

A click on a row, or the **Open** button, goes to the **Analysis** tab at the selected signal on the spectrogram. The **Analysis** tab shows the label file the row came from.

If the table is empty, the section says "No detections yet. Run predictions in the current project". If the filters hid all rows, it says "No rows match the current filters": choose "All files" and "All classes", and clear the search and the "Probability ≥" field.

## Limits on large projects

The application reads at most 2000 label files and passes at most 5000 rows to the table. The figures are computed over all files read, even when fewer rows are passed. If a limit is exceeded, the section says: "Showing the first N of M detections — export covers visible rows only". Filters, sorting, and export work only with the rows passed. The remaining signals stay in the label files.

A label file that cannot be read is skipped. The section reports it: "Skipped 1 unreadable label file". Open such a file in a text editor and check that the fields in each line are separated by tabs.

## Export

Only visible rows are exported: after filters and sorting are applied. If you need the whole table, first remove the filters, including a filled-in "Probability ≥" field. Both buttons are inactive while the table is empty.

| Button | Result |
|--------|--------|
| **Export CSV** | One CSV table for Excel, R, or Python. The application suggests the name `detections.csv` in the project folder |
| **Export to Audacity** | One label file per recording and model |

The CSV has ten columns: `recording`, `class`, `type`, `start_sec`, `stop_sec`, `duration_sec`, `mean_p`, `model`, `kind`, `label_path`. Times are in seconds. For annotations `mean_p` and `model` are empty.

**Export to Audacity** opens a window with the list of recordings in the current table. Check the ones you need ("Select all" or "Deselect all") and click "Export labels". Then choose a folder: the application saves a file `<recording>_c<channel>_<source>_<model>_audacity.txt` into it for each recording, channel, source, and model (for annotations, without a model: `<recording>_c<channel>_annotation_audacity.txt`). Two channels of one file do not land in one file. Each line of the file holds the start, the end, and the class. Audacity opens such a file with "File → Import → Labels".

After export the application says "CSV table exported" or "Audacity labels exported: N".
