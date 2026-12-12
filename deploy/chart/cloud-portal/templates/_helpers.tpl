{{- define "cloud-portal.name" -}}
{{- .Release.Name | trunc 63 | trimSuffix "-" -}}
{{- end -}}

{{- define "cloud-portal.labels" -}}
app.kubernetes.io/name: cloud-portal
app.kubernetes.io/instance: {{ .Release.Name }}
app.kubernetes.io/version: {{ .Chart.AppVersion | quote }}
app.kubernetes.io/managed-by: {{ .Release.Service }}
helm.sh/chart: {{ printf "%s-%s" .Chart.Name .Chart.Version }}
{{- end -}}

{{- define "cloud-portal.selectorLabels" -}}
app.kubernetes.io/name: cloud-portal
app.kubernetes.io/instance: {{ .Release.Name }}
{{- end -}}

{{- define "cloud-portal.externalURL" -}}
{{- required "externalURL is required" .Values.externalURL -}}
{{- end -}}

{{- define "cloud-portal.host" -}}
{{- (urlParse (include "cloud-portal.externalURL" .)).host -}}
{{- end -}}
