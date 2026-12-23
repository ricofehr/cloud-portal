import Alert from '@mui/material/Alert';
import LinearProgress from '@mui/material/LinearProgress';
import Stack from '@mui/material/Stack';
import Typography from '@mui/material/Typography';
import { errorMessage } from '../../api/errors';
import { type Column, DataTable } from '../../components/DataTable';
import { ErrorState } from '../../components/ErrorState';
import { PageHeader } from '../../components/PageHeader';
import { useConsoleConfig } from './config';
import { type Image, type ImageProjectListing, useImageCatalogue } from './images';

const columns = (project: string): Column<Image>[] => [
  { header: 'Project', render: () => project },
  { header: 'Name', render: (image) => image.name },
  { header: 'Family', render: (image) => image.family ?? '' },
  { header: 'Description', render: (image) => image.description ?? '' },
  { header: 'Architecture', render: (image) => image.architecture ?? '' },
  { header: 'Size', render: (image) => (image.diskSizeGb ? `${image.diskSizeGb} GB` : '') },
  { header: 'Status', render: (image) => image.status ?? '' },
];

function ImageProjectSection({ listing }: { listing: ImageProjectListing }) {
  const { project, images, error, isPending } = listing;

  return (
    <section aria-label={`Images of ${project}`}>
      <Typography variant="h6" component="h2" sx={{ mb: 1 }}>
        {project}
      </Typography>
      {isPending && <LinearProgress />}
      {error !== undefined && (
        <Alert severity="error">
          The images of {project} could not be listed: {errorMessage(error)}
        </Alert>
      )}
      {images && (
        <DataTable
          label={`Images of ${project}`}
          columns={columns(project)}
          rows={images}
          rowKey={(image) => image.name}
          empty={`${project} has no image.`}
        />
      )}
    </section>
  );
}

export function ImagesPage() {
  const config = useConsoleConfig();
  const listings = useImageCatalogue(config.data?.imageProjects ?? []);

  return (
    <>
      <PageHeader title="Images" />
      {config.isPending && <LinearProgress />}
      {config.error && <ErrorState error={config.error} />}
      <Stack spacing={3}>
        {listings.map((listing) => (
          <ImageProjectSection key={listing.project} listing={listing} />
        ))}
      </Stack>
    </>
  );
}
