# Troubleshooting

Each item below is what the screen says and what to do next. The full procedures are in the Projects, Predictions, and Training chapters.

## The runtime does not start

On **Home** the lamp does not turn green, or you see “Failed to start or run components” or “The operation timed out. Try again or restart the runtime.”

1. Click **Restart**.
2. Wait. The first start says: “Loading orcAI and TensorFlow (first launch may take a minute)…”
3. If the lamp is still not green, open **Jobs** and the **Errors** tab in the console.
4. When you move the application to another computer, copy the whole application. Python and the other components are already inside it. You do not install them separately.

## A recording is not added

The application accepts WAV files only. The screen says: “Only WAV audio files can be uploaded. The file “…” is not supported.” For a folder with no WAV: “The folder “…” contains no WAV files.” If the name is already taken: “a file with this name is already in the project”.

Use another WAV file or another name.

## Predictions ended with an error

In **Jobs** the row status is **Failed**. Open the **Log** or **Errors** tab and read the text. Follow that text: put the WAV back if the message says the file is missing; change the channel if the message names a channel. The general launch rules are in the Predictions chapter.

If Sidecar is not reachable, the screen says: “Cannot reach Sidecar. Start the runtime on Home and try again.”

## The Snippets indicator is not green

The warning title is: “Fewer snippets than orcAI requires.” Each split needs at least `n_batch × batch_size` snippets.

If there are enough snippets for one full batch, the application lowers `n_batch` for that split to the available number, and the step can still run. To turn the lamp green and match the command line, lower `n_batch` or `batch_size` on wizard step 4, or add annotated recordings.

If there are fewer snippets than one full batch, `n_batch` cannot be lowered further, and orcAI fails. Lower `n_batch` or `batch_size`, or build the snippets again. See the Training chapter.

## Not enough disk space

The wizard says: “Not enough disk space.” Free some space or move the project to another disk. Delete spare files in Finder. **Projects → Artifacts** lists the folders and opens them. It does not delete files itself.

## Training was interrupted

The monitor says: “After stop, the latest checkpoint stays in the model folder.” Recommendation: if you need to keep that result, give the next model another name before you start training again. How a new run works is in the Training chapter.

## Filtering removes almost nothing

The duration limits are very wide, or they are not set. On the **Filtering** tab, set a minimum and a maximum for the classes you care about. The **Example** button fills in the limits from the publication for the built-in model’s classes. A row named after a class takes priority over the **default** row, even if the limits are the same. The hint is: “Duration-limit example from the publication. No upper limits are set.” For another model: “The example is for the built-in model's classes. Open predictions from orcai-isl-v1 or orcai-nor-v1 to view it.”

## Interface elements do not fit

In **Settings → Interface**, set the scale to 100% or enlarge the window. In a window that is already open, F11 toggles full screen.

## Reporting a problem

Report problems in the [Issues](https://github.com/macalpine1987/orcAI-Desktop/issues) section of the [orcAI Desktop](https://github.com/macalpine1987/orcAI-Desktop) repository. Include:

- the version (**Help & About → About**) and the system;
- the section and the sequence of actions;
- for a failed job: the log (**Export log** in **Jobs**) and the line from the **Command** tab.
