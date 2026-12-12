package com.credx.keyforge.repository;

import com.credx.keyforge.entity.ServiceCategory;
import com.credx.keyforge.entity.ServiceListing;
import com.credx.keyforge.entity.ServiceStatus;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.util.List;
import java.util.Optional;

public interface ServiceListingRepository extends JpaRepository<ServiceListing, String> {

    Optional<ServiceListing> findBySlug(String slug);

    List<ServiceListing> findByProviderUserIdOrderByCreatedAtDesc(String providerUserId);

    List<ServiceListing> findAllByOrderByCreatedAtDesc();

    List<ServiceListing> findByStatusOrderByCreatedAtDesc(ServiceStatus status);

    List<ServiceListing> findByCategoryAndStatusOrderByCreatedAtDesc(ServiceCategory category, ServiceStatus status);

    @Query("SELECT s FROM ServiceListing s WHERE s.status = :status " +
           "AND (LOWER(s.name) LIKE LOWER(CONCAT('%', :search, '%')) " +
           "     OR LOWER(s.description) LIKE LOWER(CONCAT('%', :search, '%')) " +
           "     OR LOWER(s.providerName) LIKE LOWER(CONCAT('%', :search, '%'))) " +
           "ORDER BY s.createdAt DESC")
    List<ServiceListing> searchByStatus(@Param("status") ServiceStatus status, @Param("search") String search);

    @Query("SELECT s FROM ServiceListing s WHERE s.status = :status " +
           "AND s.category = :category " +
           "AND (LOWER(s.name) LIKE LOWER(CONCAT('%', :search, '%')) " +
           "     OR LOWER(s.description) LIKE LOWER(CONCAT('%', :search, '%')) " +
           "     OR LOWER(s.providerName) LIKE LOWER(CONCAT('%', :search, '%'))) " +
           "ORDER BY s.createdAt DESC")
    List<ServiceListing> findByCategoryAndStatusAndSearch(
            @Param("category") ServiceCategory category,
            @Param("status") ServiceStatus status,
            @Param("search") String search
    );

    @Query("SELECT s.id FROM ServiceListing s WHERE s.providerUserId = :providerUserId")
    List<String> findIdsByProviderUserId(@Param("providerUserId") String providerUserId);
}
