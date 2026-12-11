# Jobs

Predictions, filtering, the training steps, and a model test run as jobs: one at a time, in queue order. The **Jobs** section shows the queue and the history of the active project. The section stays unavailable until a project is selected.

The **Command** column keeps the orcAI command name: `predict`, `filter-predictions`, `train`, `test`, and the others. That is how a row matches the orcAI documentation, even where the rest of the interface says “predictions”.

Until Sidecar is running, the screen says: “Sidecar is not connected.” Start the runtime on the **Home** page.

## Table

Above the table there are four filters: **All**, **Active**, **Errors**, **History**. On the right are **Clear** and **Export log**.

| Column | What it shows |
|--------|----------------|
| **Command** | The orcAI command name |
| **Target** | The file, model, or step the job belongs to |
| **Status** | One of the states below |
| **Progress** | How far a running job has got |
| **Started** | When the job started. A queued job shows a dash |
| **Duration** | How long the job has run or ran. A queued job shows a dash |

| Status | Meaning |
|--------|---------|
| Queued | Waiting until the previous job finishes |
| Running | In progress |
| Done | Finished without an error |
| Failed | Finished with an error. The text is in the console |
| Cancelled | Stopped by hand, or removed with a plan |

A row offers one action:

| Status | Button | What it does |
|--------|--------|----------------|
| Running | **Cancel** | Stops the job |
| Queued | **Remove** | Takes a job off the queue before it starts |
| Failed | **Retry** | Queues the same job again |
| Done | **Open** | Shows the result file |

If a finished job has no file, the application says: “No result file found for this job.”

A job from the wizard plan carries a shared plan id. **Cancel** and **Remove** also take off the steps of that plan that are still queued. Another step of the same plan that is already running is not stopped by that click.

**Clear** asks you to confirm: “Clear job history?” Then: “Jobs of the active project will be removed. Running ones among them are cancelled. This cannot be undone.” Completed jobs of another project stay.

## Console

The panel at the bottom is “Job log”. You can collapse it. The tabs are:

| Tab | What it holds |
|-----|----------------|
| **Log** | The orcAI messages from the job |
| **Inspector** | The launch parameters and the result as JSON. Until you select a job: “Select a job in Jobs.” |
| **Errors** | Error messages only. If there are none: “No errors.” |
| **Command** | The exact `orcai` line. You can copy it and run it in a terminal |

**Export log** saves the log of the selected job.

## What remains after you quit

Finished jobs are kept between application launches. Unfinished jobs are removed when you quit (⌘Q) or click **Stop** on the **Home** page. Hiding the window with the close button or ⌘W does not stop the queue: the jobs keep running.
