# Glossary

The definitions follow the orcAI 3.0.5 documentation and the paper about it (Bonhoeffer et al., _Marine Mammal Science_ 42(1): e70083, DOI 10.1111/mms.70083). Where a default value is given, it comes from the orcAI parameter file.

## Terms

| Term | Definition |
|------|------------|
| Annotation | A recording labeled by a person: which sound is heard in which interval. Stored in an Audacity label text file (`.txt`) with the same name as the recording. Not to be confused with the label file that predictions create |
| Batch | A group of snippets that the model processes in one training step. The batch size is the `batch_size` parameter, 64 by default |
| Probability | A number from 0 to 1 that the model outputs for each class at each moment of the recording. The closer to 1, the more confident the model is that a sound of this class is present. It is the model’s estimate, not a share of correct answers |
| Train / val / test sets (TVT) | Three non-overlapping parts of the snippet set. The training set (train) changes the model weights. The validation set (val) does not change the weights: it is used to follow the training and to choose the best model. The test set (test) takes no part in training or model selection and is used for the final assessment. Default shares: 0.8 / 0.1 / 0.1 |
| Hyperparameters | Parameters that are set before training and that the model does not learn itself: the number of filters, kernel size, dropout rate, the number of LSTM units, batch size, and others. The model weights, in contrast, are learned during training |
| Fine-tuning | Continuing the training of an existing model on new data. The classes, spectrogram settings, and architecture stay as in the original model |
| Class | The code of a sound in the model parameters and in label files, for example `WHISTLE`. The model defines the set of classes. Not to be confused with the type |
| Pipeline | The sequence of steps that data passes through during training: spectrograms, label arrays, snippet table, TVT tables, TVT datasets, training, and testing. Hyperparameter search can be added |
| Label file | The text file with the result of predictions (`*_predicted.txt`): start and end of the interval, class label, mean probability, and label source. Labels get a suffix (`*` by default) so that they can be told apart from annotations |
| Threshold | The minimum probability at which an interval is written to the label file. 0.5 by default. A higher threshold gives fewer false detections but more missed signals |
| Window size (`nfft`) | The number of samples in one window of the fast Fourier transform (FFT). 512 by default at 48,000 Hz, which is about 10.7 ms. A larger window is more precise in frequency and coarser in time |
| Label synonyms | The mapping between the labels in annotations and the model’s classes, for example “buzzing” → `BUZZ`. Stored in the `call_equivalences.json` file. In orcAI commands it is passed with `-ce` |
| Snippet | A fixed-length piece of a spectrogram (4 s by default). One snippet is one training example |
| Spectrogram | An image of sound: time on the horizontal axis, frequency on the vertical axis, brightness showing the sound level in decibels. orcAI computes it with a short-time Fourier transform (Hann window), keeps the range 0–16,000 Hz, and scales the values to a common range by the 0.01 and 0.999 quantiles |
| Type | The readable name of a signal in the detection table. Often taken from the label synonym. Not to be confused with the class |
| Window hop (`n_overlap`) | The number of samples by which the FFT window advances. The parameter name suggests overlap, but in orcAI it is a hop: the value is passed as `hop_length`. 256 samples by default, about 5.3 ms, so with a window size of 512 the windows overlap by half. The hop can be larger than the window |
| Epoch | One pass over the training set: every batch once. The default number of epochs is 30 |
| `val_MBA` | Masked binary accuracy on the validation set: the share of correct binary answers “a sound of this class is present / absent”, counted only where the recording has labels. Classes without labels in a recording are not counted. The metric is used to choose the best model (`monitor = val_MBA` by default) |
| Early stopping (`EarlyStopping`) | Training stops when `val_MBA` has not improved for a set number of epochs in a row (10 by default). The weights of the best epoch are kept |
| Learning-rate reduction (`ReduceLROnPlateau`) | If `val_MBA` has not improved for 3 epochs in a row, the learning rate is multiplied by 0.5, down to a floor of `1e-07`. The default starting rate is `1e-04` |
| Learning rate (`learning_rate`) | The size of the step with which the optimizer changes the weights. A rate that is too high makes training unstable, one that is too low makes it slow |
| Class weights (`call_weights`) | Multipliers that make rare classes count more during training. Not set by default (`null`) |

## Application sections and orcAI commands

| Application section | orcAI command | Files |
|---------------------|---------------|-------|
| Project creation | `init` | `*_orcai_parameter.json` |
| Recording table | `create-recording-table` | `recording_table.csv` |
| Predictions | `predict` | `*_predicted.txt` |
| Filtering | `filter-predictions` | `*_predicted_filtered.txt`, `*_call_duration_limits.json` |
| Pipeline: spectrograms | `create-spectrograms` | project spectrograms |
| Pipeline: label arrays | `create-label-arrays` | project label arrays |
| Pipeline: snippet table | `create-snippet-table` | snippet table |
| Pipeline: TVT tables | `create-tvt-snippet-tables` | train / val / test tables |
| Pipeline: TVT datasets | `create-tvt-data` | train / val / test datasets |
| Hyperparameter search | `hpsearch` | hyperparameter file, shards, and search logs |
| Training | `train` | `models/<name>/` |
| Fine-tuning | `train` with `-lm` or `-lmf` | `models/<name>/` |
| Model testing | `test` | test results in the model folder |
| Label synonyms | the `-ce` option of `create-label-arrays` | `call_equivalences.json` |

The Predictions section corresponds to the `predict` command.

## Sound classes

Class codes are not translated, so that your results can be matched with publications. The built-in models `orcai-isl-v1` and `orcai-nor-v1` contain seven classes. The Type column shows the English names from the table below. Those names are not translations of the codes.

The orcAI paper (Bonhoeffer et al., 2025, section 2.1.1) splits these seven classes into vocalizations and incidental sounds. The orcAI README calls the first group intentional communication signals and the second group sounds not meant for communication. The definitions below follow the paper.

| Class | Type in the application | Sound |
|-------|-------------------------|-------|
| `SS` | pulsed calls | Stereotyped discrete pulsed calls. The spectrogram shows harmonics. This is a broad class, not one call type from the catalogue, which the paper cites |
| `WHISTLE` | whistles | Tonal whistles. The fundamental frequency is usually higher than that of pulsed calls. They have been interpreted as short-range communication |
| `HERDING` | herding calls | The Icelandic herding call I36: a relatively low and steady frequency. It is given while feeding, before a tail slap, but not before every tail slap |
| `BUZZ` | buzzing | A rapid series of echolocation clicks with a very short interval. Often right after a tail slap, to locate incapacitated prey |
| `PHS` | prey handling sounds | Prey handling sounds: short broadband pulses, mostly at lower frequencies, after a tail slap, while the whale eats incapacitated herring |
| `BR` | breathing | Breathing. In the paper’s training data this class was marked on animal-borne tag recordings: the quiet gap while the tag is in the air. A hydrophone recording may not contain it |
| `TAILSLAP` | tail slaps | An underwater strike of the underside of the fluke on a herring school. A broadband sound of about 0.3 s, with energy around 46 kHz |

The `orcai-isl-v1` model was trained on recordings of killer whales feeding on herring off Iceland. The paper says the model can be adapted to other populations by training on comparable data. The application offers fine-tuning and training from scratch for this. The paper does not describe `orcai-nor-v1`. In the application it is `orcai-isl-v1` fine-tuned on Norwegian data for 30 epochs.

The exact set of classes depends on the model. You can see it in the model description in the **Models** section.
