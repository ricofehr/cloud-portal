import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { expect, test, vi } from 'vitest';
import { ApiError } from '../api/errors';
import { ConfirmDialog } from './ConfirmDialog';
import { DataTable } from './DataTable';
import { ErrorState } from './ErrorState';
import { areValidLabels, fromLabels, type Label, LabelsEditor, toLabels } from './LabelsEditor';

const rows = Array.from({ length: 30 }, (_, index) => ({ id: `row-${index + 1}` }));
const columns = [{ header: 'ID', render: (row: { id: string }) => row.id }];

test('the data table pages through its rows', async () => {
  render(<DataTable label="Rows" columns={columns} rows={rows} rowKey={(row) => row.id} empty="Nothing" />);
  expect(screen.getByText('row-25')).toBeInTheDocument();
  expect(screen.queryByText('row-26')).not.toBeInTheDocument();

  await userEvent.click(screen.getByRole('button', { name: /next page/i }));

  expect(screen.getByText('row-30')).toBeInTheDocument();
  expect(screen.queryByText('row-1')).not.toBeInTheDocument();
});

test('the data table says when there is nothing to show', () => {
  render(<DataTable label="Rows" columns={columns} rows={[]} rowKey={(row) => row.id} empty="Nothing here" />);

  expect(screen.getByText('Nothing here')).toBeInTheDocument();
});

test('the confirm dialog enables its action only once the expected text is typed', async () => {
  const onConfirm = vi.fn(() => Promise.resolve());
  const onClose = vi.fn();
  render(
    <ConfirmDialog title="Delete thing" confirmLabel="Delete" typeToConfirm="my-thing" onConfirm={onConfirm} onClose={onClose}>
      This cannot be undone.
    </ConfirmDialog>,
  );
  const action = screen.getByRole('button', { name: 'Delete' });
  expect(action).toBeDisabled();

  await userEvent.type(screen.getByLabelText('Type my-thing to confirm'), 'my-thin');
  expect(action).toBeDisabled();
  await userEvent.type(screen.getByLabelText('Type my-thing to confirm'), 'g');
  await userEvent.click(action);

  expect(onConfirm).toHaveBeenCalledOnce();
  expect(onClose).toHaveBeenCalledOnce();
});

test('the confirm dialog stays open and shows the error when the action fails', async () => {
  const onClose = vi.fn();
  render(
    <ConfirmDialog
      title="Delete thing"
      confirmLabel="Delete"
      onConfirm={() => Promise.reject(new ApiError(400, 'FAILED_PRECONDITION', 'the thing is in use'))}
      onClose={onClose}
    >
      Sure?
    </ConfirmDialog>,
  );

  await userEvent.click(screen.getByRole('button', { name: 'Delete' }));

  expect(await screen.findByText('the thing is in use')).toBeInTheDocument();
  expect(onClose).not.toHaveBeenCalled();
});

function EditableLabels({ initial }: { initial: Label[] }) {
  const [labels, setLabels] = useState(initial);
  return (
    <>
      <LabelsEditor labels={labels} onChange={setLabels} />
      <output>{JSON.stringify(fromLabels(labels))}</output>
    </>
  );
}

test('the labels editor adds, changes and removes labels', async () => {
  render(<EditableLabels initial={toLabels({ env: 'dev', team: 'core' })} />);

  await userEvent.click(screen.getByRole('button', { name: 'Remove label 2' }));
  await userEvent.clear(screen.getByLabelText('Label 1 value'));
  await userEvent.type(screen.getByLabelText('Label 1 value'), 'prod');
  await userEvent.click(screen.getByRole('button', { name: 'Add label' }));
  await userEvent.type(screen.getByLabelText('Label 2 key'), 'owner');
  await userEvent.type(screen.getByLabelText('Label 2 value'), 'ada');

  expect(screen.getByRole('status')).toHaveTextContent('{"env":"prod","owner":"ada"}');
});

test('the labels editor explains the rule for an invalid label', async () => {
  render(<EditableLabels initial={[]} />);

  await userEvent.click(screen.getByRole('button', { name: 'Add label' }));
  await userEvent.type(screen.getByLabelText('Label 1 key'), 'Env');

  expect(screen.getByText(/Keys start with a lowercase letter/)).toBeInTheDocument();
  expect(areValidLabels([{ key: 'env', value: 'a' }, { key: 'env', value: 'b' }])).toBe(false);
});

test('the error state names the missing permission of a permission error', () => {
  render(<ErrorState error={new ApiError(403, 'PERMISSION_DENIED', 'permission "iam.serviceAccounts.list" denied on project "my-project"')} />);

  expect(screen.getByText('You do not have permission to view this page')).toBeInTheDocument();
  expect(screen.getByText('iam.serviceAccounts.list')).toBeInTheDocument();
});

test('the error state shows the platform message when no permission is named', () => {
  render(<ErrorState error={new ApiError(403, 'PERMISSION_DENIED', 'the caller may not do this')} />);

  expect(screen.getByText('You do not have permission to view this page')).toBeInTheDocument();
  expect(screen.getByText('the caller may not do this')).toBeInTheDocument();
});

test('the error state shows other failures as they are', () => {
  render(<ErrorState error={new ApiError(500, 'INTERNAL', 'storage is unavailable')} />);

  expect(screen.getByText('storage is unavailable')).toBeInTheDocument();
  expect(screen.queryByText('You do not have permission to view this page')).not.toBeInTheDocument();
});
