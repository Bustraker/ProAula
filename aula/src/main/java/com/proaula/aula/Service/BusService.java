package com.proaula.aula.Service;

import java.util.List;

import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Service;

import com.proaula.aula.Entity.Bus;
import com.proaula.aula.Repository.BusRepository;
import com.proaula.aula.Repository.AsientoRepository;
import com.proaula.aula.Repository.AsignacionRutaBusRepository;
import com.proaula.aula.Repository.PasajeRepository;
import com.proaula.aula.exception.AulaException;
import com.proaula.aula.dto.BusConsultaDto;
import com.proaula.aula.dto.BusConsultaMapper;
import com.proaula.aula.dto.BusResponseDto;
import org.springframework.transaction.annotation.Transactional;

@Service
public class BusService {
    @Autowired
    private BusRepository busRepository;

    @Autowired
    private AsientoRepository asientoRepository;

    @Autowired
    private AsignacionRutaBusRepository asignacionRutaBusRepository;

    @Autowired
    private PasajeRepository pasajeRepository;

    public List<Bus> getAllBuses() {
        return busRepository.findAllWithDetails();
    }

    /** Returns up to {@code limit} most recently registered buses for admin dashboard feeds. */
    @Transactional(readOnly = true)
    public List<Bus> getRecentBuses(int limit) {
        int safeLimit = Math.max(1, limit);
        return busRepository.findAll(
            org.springframework.data.domain.PageRequest.of(
                0,
                safeLimit,
                org.springframework.data.domain.Sort.by(org.springframework.data.domain.Sort.Order.desc("id"))
            )
        ).getContent();
    }

    public Bus getBusById(Long id) {
        return busRepository.findByIdWithDetails(id).orElse(null);
    }

    public Bus saveBus(Bus bus) {
        prepareForPersistence(bus);
        return busRepository.save(bus);
    }

    @Transactional(readOnly = true)
    public boolean existsByPlaca(String placa) {
        String normalized = normalizePlaca(placa);
        return normalized != null && busRepository.existsByPlacaIgnoreCase(normalized);
    }

    @Transactional(readOnly = true)
    public boolean existsByPlacaExcludingId(String placa, Long id) {
        String normalized = normalizePlaca(placa);
        if (normalized == null) {
            return false;
        }
        return id == null
            ? busRepository.existsByPlacaIgnoreCase(normalized)
            : busRepository.existsByPlacaIgnoreCaseAndIdNot(normalized, id);
    }

    private void prepareForPersistence(Bus bus) {
        if (bus == null) {
            return;
        }
        if (bus.getPlaca() != null) {
            bus.setPlaca(bus.getPlaca().trim());
        }
        if (bus.getModelo() != null) {
            bus.setModelo(bus.getModelo().trim());
        }
    }

    private String normalizePlaca(String placa) {
        if (placa == null) {
            return null;
        }
        String trimmed = placa.trim();
        return trimmed.isEmpty() ? null : trimmed;
    }

    @Transactional(readOnly = true)
    public List<BusResponseDto> getAllBusResponses() {
        return busRepository.findAllWithDetails().stream()
                .map(BusResponseDto::from)
                .toList();
    }

    @Transactional(readOnly = true)
    public BusResponseDto getBusResponse(Long id) {
        return busRepository.findByIdWithDetails(id)
                .map(BusResponseDto::from)
                .orElse(null);
    }

    @Transactional
    public BusResponseDto saveBusResponse(Bus bus) {
        prepareForPersistence(bus);
        return BusResponseDto.from(busRepository.save(bus));
    }

    @Transactional(readOnly = true)
    public List<BusConsultaDto> getBusConsultations() {
        List<Bus> buses = busRepository.findAllWithDetails();
        return BusConsultaMapper.authenticatedBuses(buses);
    }

    @Transactional
    public void deleteBus(Long id) {
        if (id == null || !busRepository.existsById(id)) {
            return;
        }
        if (hasRelatedRecords(id)) {
            throw new AulaException(
                "No se puede eliminar el bus porque tiene asientos, asignaciones o pasajes asociados.",
                "RESOURCE_IN_USE");
        }
        busRepository.deleteById(id);
    }

    @Transactional(readOnly = true)
    public boolean hasRelatedRecords(Long id) {
        return id != null && (asientoRepository.existsByBus_Id(id)
                || asignacionRutaBusRepository.existsByBus_Id(id)
                || pasajeRepository.existsByBus_Id(id));
    }
    
    public long count() {
        return busRepository.count();
    }
}