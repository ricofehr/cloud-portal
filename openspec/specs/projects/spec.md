# projects Specification

## Purpose
Project management in the console: seeing the projects a person may use and creating, editing and
deleting them.

## Requirements

### Requirement: Project list
The console SHALL list the projects the platform returns for the signed-in person, with their
name, id, number, labels and state.

#### Scenario: Listing
- **WHEN** the person opens the manage-resources page
- **THEN** they see every project the platform lists for them, across all result pages

### Requirement: Project creation
The console SHALL create a project from an id, an optional display name and optional labels,
SHALL validate the id against the platform's project id rules before submitting, and SHALL follow
the resulting operation.

#### Scenario: Creation
- **WHEN** the person submits a valid project id
- **THEN** the project is created, appears in the list, and can be selected in the project picker

#### Scenario: Invalid id
- **WHEN** the person types an id that breaks the project id rules
- **THEN** the form explains the rule and does not submit

#### Scenario: Id already taken
- **WHEN** the platform answers that the id already exists
- **THEN** the form stays open with the person's input and shows the platform's message

### Requirement: Project editing
The console SHALL let the person change the display name and the labels of a project.

#### Scenario: Changing labels
- **WHEN** the person adds, changes or removes a label and saves
- **THEN** the project shows the new labels and its other fields are unchanged

### Requirement: Project deletion with confirmation
The console SHALL delete a project only after the person confirms by typing its id, and SHALL
warn that everything the project owns is deleted with it.

#### Scenario: Confirmed deletion
- **WHEN** the person types the project id in the confirmation dialog and confirms
- **THEN** the project is deleted and leaves the list and the project picker

#### Scenario: Deleting the current project
- **WHEN** the deleted project is the current one
- **THEN** the console has no current project and asks the person to select one

#### Scenario: Wrong confirmation
- **WHEN** the typed text does not match the project id
- **THEN** the delete action stays disabled
