# Models

The **Models** section lists every model you can use in the project: the built-in ones and the ones you trained. Here you choose a model for predictions, run a quality check, move models between computers, and open fine-tuning.

An orcAI model is a folder. It holds the weights (a `.keras` or `.h5` file) and an `orcai_parameter.json` file with the settings: the list of classes, the spectrogram and snippet parameters, and the architecture. The application finds these folders by the `orcai_parameter.json` file in the `models/` and `output/` subfolders and in the project folder itself.

## Built-in models

| Model | Description |
|-------|-------------|
| `orcai-isl-v1` | Trained on recordings of killer whales feeding on herring off Iceland |
| `orcai-nor-v1` | The `orcai-isl-v1` model, fine-tuned on Norwegian data for 30 epochs |

Both models distinguish seven classes: `BR`, `BUZZ`, `HERDING`, `PHS`, `SS`, `TAILSLAP`, `WHISTLE`. They ship with the application. You cannot export a built-in model, open its folder, or test it on project data. To check such a model on your own data, fine-tune a copy: a test runs for a model trained in the project.

**Important.** The built-in models were trained on data from specific places and populations. On your recordings the quality may be lower. Do not trust a result until you have compared it with annotations or by ear on part of the recordings.

## The model table

Each row is one model. Click a row to see the description and the card. **Use** assigns the model for predictions.

| Column | What it shows |
|--------|---------------|
| Model | The model name |
| Type | “built-in” or “project” |
| Classes | The number of classes the model was trained on |
| Monitor metric | The metric watched during training and its best value on the validation set. For example, `val_MBA 0.912`. A dash appears when the model has no such data |
| Trained | The training date. For built-in models: “shipped with the app” |
| Size | The size of the model folder |

The row of the model currently assigned for predictions is highlighted.

The **monitor metric** is the number by which training picked the best epoch. It refers to the validation set, not to the test. Do not use it to compare models with different sets of classes or different data. The test is for that.

## Description and card

The **Description** panel says briefly what the model is. For built-in models it names the data used. For models trained in the project it says “trained in this project” and gives the number of classes. Below the description there is always a reminder: apply a model only to the frequencies and classes it was trained on. The class set and the spectrogram parameters are stored in `orcai_parameter.json` next to the weights. In Predictions you can choose any model from the list. Mismatches with the project parameters block **Test** only.

The card on the right shows:

- the model name and the path to its folder;
- the list of files in the folder;
- the action buttons (see below);
- the test result, if a test has already been run.

If the application finds mismatches between the model and the project parameters, a note appears under the buttons. See “Compatibility”.

## Actions

| Button | What it does |
|--------|--------------|
| **Use** | Assigns the selected model for predictions in the active project and opens the **Parameters** tab of the **Predictions** section |
| **Fine-tune** | Opens the training wizard in the fine-tuning scenario, with the selected model as the base |
| **Test** | Queues a `test` job: checks the trained model on the project’s test set |
| **Open folder** | Shows the trained model’s folder in the file manager. The folder of a built-in model is inside the app and cannot be opened |
| **Import** | Copies a model from another folder into the project |
| **Export** | Copies a trained project model to a folder you choose |

Import and Export are above the table. They need an active project and the desktop application.

### Use

The button stores the model as the project’s prediction model and opens **Parameters**. Then you start predictions as usual (see the “Predictions” chapter).

You can assign any model from the list, even if the application found mismatches with the project parameters. If the project has no parameter file yet, the application assigns the model and says: “Model assigned without a compatibility check (no project parameters).”

**Important.** Apply a model only to the classes and frequencies it was trained on. If your recordings come from other equipment or cover another frequency range, the result can be wrong even when the application warns about nothing.

### Fine-tune

The button opens the wizard in the fine-tuning scenario. The selected model becomes the base. The classes and spectrogram parameters are inherited from it. For details see the “Training” chapter, section “Fine-tuning”.

The button is unavailable in two cases. First: the project goal is neither “Model training” nor “Full cycle”. The hint reads: “Training is available when the project goal is Model training or Full cycle”. You change the goal in the **Projects** section. Second: the recording table has no rows. The hint reads: “Add at least one row to the project recording table first.”

### Test

A test measures the quality of a trained model on the project’s test set. It needs:

1. A model trained in the project. You cannot test built-in models: “Built-in models are tested on the project dataset after you train your own copy.”
2. Sidecar and the orcAI engine running (start them on **Home**).
3. A `tvt_data` folder with the datasets in the project. The training wizard or the `create-tvt-data` step on the **Pipeline** creates it. If the folder is missing, the application says: “TVT datasets are missing (tvt_data/train_dataset). Run the pipeline through TVT creation first.”
4. The project parameter file `<name>_orcai_parameter.json`. Without it the application says: “Project parameter file (*_orcai_parameter.json) is missing. Create parameters in Training or Projects first.”
5. Project parameters that match the model’s parameters (see “Compatibility”).

Pressing the button queues the job. The application says: “Test job queued — open Jobs to follow progress.” The **Jobs** section opens, where the job runs.

**Test** stays unavailable while the application is still checking the compatibility of the selected model.

A test always checks the model on the unfiltered set when `tvt_data` contains one. If it does not, the job writes the warning “… not found — skipping the unfiltered test set” to its log and runs only the main test. The “Training” chapter, section “Unfiltered test”, explains what the unfiltered set is.

### Import

Press **Import** and choose the model folder. It must contain `orcai_parameter.json` and a `.keras` or `.h5` weights file. The application copies the folder to `models/<name>/` in the project. The name comes from the `name` field of the parameter file, or from the folder name if the field is absent.

If a model with that name already exists, the import is rejected. Rename the folder, or delete the earlier copy by hand, and try again.

After the import the model appears in the table and is selected. The application says: “Model “<name>” imported into the project.”

### Export

Select a trained project model in the table and press **Export**. Then choose the folder for the copy. The application creates a subfolder named after the model, says “Model “<name>” copied.”, and shows the subfolder in the file manager. If a subfolder with that name already exists, the export is rejected.

The button is unavailable for built-in models: “Built-in models cannot be exported — they already ship with the app.”

Export and import move the whole folder, test results included. This is how you pass a model to colleagues or move it to another project.

## Test results

When a test has finished, the card shows the **Test results** block. The data comes from files in the model’s own `test/` folder. If no test has been run, the block says: “No test/*_metrics.json yet — run Test after training.”

The block shows:

- three numbers for the whole model: **MBA**, **Precision**, and **Recall**;
- for each class, a coloured bar and a number: **F1**.

The card shows the results on the regular (filtered) test set, the `test_data_*` files. The results of the unfiltered test are saved next to them in the `test_unfiltered_dataset_*` files, but the card does not show them. Find them with **Open folder**, in the `test/` subfolder.

### How the numbers are computed

orcAI evaluates the model frame by frame. The test recordings are cut into snippets, and each snippet into time steps. For each class the model gives the probability that the sound is present at that moment. A probability of 0.5 or higher counts as the answer “sound present”. The test threshold of 0.5 is fixed and does not depend on the prediction threshold.

For each class separately, orcAI compares the answers with the annotation and counts four numbers:

- **TP**: the sound is in the annotation, and the model found it;
- **FN**: the sound is in the annotation, and the model missed it;
- **FP**: the sound is not in the annotation, but the model “heard” it;
- **TN**: there is no sound, and the model found none.

Time steps where the class is masked (the annotation has no data for it) are left out of the count.

These numbers give the measures:

| Measure | Formula | How to read it |
|---------|---------|----------------|
| Precision (PR) | TP ÷ (TP + FP) | The share of the model’s findings that really belong to the class. Low precision means many false detections |
| Recall (RE) | TP ÷ (TP + FN) | The share of the real signals of the class that the model found. Low recall means the model misses many |
| F1 | 2·TP ÷ (2·TP + FP + FN) | One number that combines precision and recall. It equals 1 when there are no errors |
| MBA | the share of correct answers among all unmasked time steps | The overall share of correct “present / absent” answers across all classes and time steps |

If the denominator for a class is zero, the measure is undefined and the card shows a dash. This happens, for example, when the test set has no time step of that class.

The **Precision** and **Recall** numbers in the top row of the card are averages over classes: the application takes the PR and RE of each class and averages them, skipping undefined values. All classes count equally, rare and frequent alike. The per-class **F1** values appear as bars. The precision and recall of each class are in the file `test/test_data_confusion_table.csv`.

The colour of an F1 bar is the application’s hint: 0.7 and above is green, 0.5 to 0.7 is medium, below 0.5 is low. This is not a scientific quality boundary. Under the numbers the card says: "Precision and recall are the mean across classes." The F1 bar tooltip says the colour is set by the application.

### How to read the results

- **Do not rely on MBA alone.** Recordings contain far more silence and noise than sound. A model that almost always answers “no sound” gets a high MBA although it finds nothing. Look at F1, precision, and recall per class.
- **Compare classes.** The measures of different classes can differ a lot. Recommendation: if a class has a low F1, check how many annotated examples of that class went into training.
- **Read precision and recall together.** High precision with low recall means the model is cautious and misses a lot. Low precision with high recall means it finds too much. Recommendation: in the first case you can try lowering the probability threshold in predictions, in the second case raising it.
- **Remember how the test is scored.** A frame-by-frame score is not the same as “found the whole call or not”. For practical work, also check the result on the unfiltered set and listen to part of the recordings.
- **Compare only what is comparable.** You can compare two models if the test sets are the same, that is, taken from the same project data.

Recommendation. A good test score does not guarantee the same quality on recordings from another place or other equipment. Check the model on several recordings that were not part of the training.

## Compatibility

The application compares a trained model with the project parameter file `<name>_orcai_parameter.json`. It compares:

- the spectrogram parameters: `sampling_rate`, `nfft`, `n_overlap`, `freq_range`, `quantiles`, `duration`;
- the classes (`calls`): the number of classes, their order, and whether each project class is among the model’s classes. Letter case is ignored.

If they differ, the card says: “Project parameters differ from this model (N mismatches). Predictions can still use it. Test on the project dataset is blocked.” If the project has no parameter file, no check is done: “Project has no orcai_parameter.json — spectrogram/class compatibility was not checked.”

**Test** is unavailable when they differ, because it reads the project parameters. The hint on the button: “Test reads the project parameters, which do not match this model”.

To remove the mismatch:

1. Open the project parameter file and make the spectrogram and the classes match the model. Or
2. Train a model on the project parameters.

**Important.** The check compares the model only with the project parameter file, not with your recordings. A model is built for the classes and spectrogram parameters it was trained with. If your recordings cover another frequency range, the prediction result can be wrong without any message.

## When something does not work

| What you see | What to do |
|--------------|------------|
| “Select an active project first.” | Select or create a project in the **Projects** section |
| “Start the orcAI engine on Home to run a test.” | Press **Start** on **Home** |
| “Select a model in the table to open the fine-tune wizard.” | Select a row in the table |
| “Select a project-trained model in the table.” | For export, select a model trained in the project |
| “Built-in models are tested on the project dataset after you train your own copy.” | Fine-tune the built-in model and test the copy |
| “No test/*_metrics.json yet — run Test after training.” | No test was run for this model, or it did not finish. Press **Test** and wait for the job to end in **Jobs** |
| The import is rejected | Check that the folder has `orcai_parameter.json` and a `.keras` or `.h5` file, and that `models/` has no model with that name |
